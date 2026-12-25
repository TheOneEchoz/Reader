package io.github.theoneechoz.tankobon;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Library files handed over by the page, many in one message, as they are (the page has already encrypted them).
 * A message: "TKB1", the length of the heading (4 bytes, lowest first), the heading, then the files one after another.
 * The heading: the message's number, then a line "length path" for each file.
 */
class FileBatch {
    private final File root;

    FileBatch(File root) { this.root = root; }

    /** Writes every file of a message. The answer: {"id":7}, with "bad":{"2":"why"} for the files that could not be written. */
    String write(byte[] m) {
        String id = "0";
        StringBuilder bad = new StringBuilder();
        try {
            if (m == null || m.length < 8 || m[0] != 'T' || m[1] != 'K' || m[2] != 'B' || m[3] != '1') return "{\"id\":0}";
            int headLen = (m[4] & 255) | (m[5] & 255) << 8 | (m[6] & 255) << 16 | (m[7] & 255) << 24;
            if (headLen < 1 || headLen > m.length - 8) return "{\"id\":0}";
            String[] head = new String(m, 8, headLen, StandardCharsets.US_ASCII).split("\n");
            id = Long.toString(Long.parseLong(head[0]));
            long at = 8L + headLen;
            for (int i = 1; i < head.length; i++) {
                String why;
                try {
                    int sp = head[i].indexOf(' ');
                    long len = Long.parseLong(head[i].substring(0, sp));
                    if (len < 0 || at + len > m.length) throw new Exception("cut short");
                    put(head[i].substring(sp + 1), m, (int) at, (int) len);
                    at += len;
                    continue;
                } catch (Exception e) {
                    why = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
                }
                // where the next file begins may not be known any more: this one and all after it have failed
                for (int k = i; k < head.length; k++) bad.append(bad.length() > 0 ? "," : "").append('"').append(k - 1).append("\":\"").append(why.replaceAll("[^A-Za-z0-9 .,:()/_-]", " ")).append('"');
                break;
            }
        } catch (Exception e) {
            return "{\"id\":0}"; // (not understood: the page gets no answer to its message, and writes the files the old way)
        }
        return bad.length() == 0 ? "{\"id\":" + id + "}" : "{\"id\":" + id + ",\"bad\":{" + bad + "}}";
    }

    private void put(String rel, byte[] m, int at, int len) throws Exception {
        if (!LanTransfer.REL.matcher(rel).matches()) throw new Exception("not a library file");
        File f = new File(root, rel), dir = f.getParentFile();
        if (dir != null && !dir.isDirectory()) {
            dir.mkdirs(); // (says no when another thread has just made it)
            if (!dir.isDirectory()) throw new Exception("the folder could not be made");
        }
        File tmp = new File(f.getPath() + ".part" + Thread.currentThread().getId());
        try {
            try (FileOutputStream os = new FileOutputStream(tmp)) { os.write(m, at, len); }
            if (!tmp.renameTo(f)) {
                f.delete();
                if (!tmp.renameTo(f)) throw new Exception("the file could not be put in place");
            }
        } finally {
            if (tmp.exists()) tmp.delete();
        }
    }
}
