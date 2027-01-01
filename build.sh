#!/bin/bash
# build.sh MINUTES : builds gex's 64-bit Wine; what is done stays in ~/.cache/gex, so that a second run goes on from there
set -u
export HOME=/root DEBIAN_FRONTEND=noninteractive
C=c690edca39a092a2ed2222d040567093545a6858; here=$PWD; mkdir -p /result/logs
say() { echo "::notice::$*"; }
bad() { echo "::error::$(echo "$*" | tail -c 3000 | sed ':a;N;$!ba;s/%/%25/g;s/\n/%0A/g')"; }
apt-get -qq install -y --no-install-recommends wget gnupg build-essential make flex bison gettext pkg-config git python3 curl m4 autoconf automake libtool \
  ninja-build gperf perl cmake file bzip2 unzip patch rsync bc gcc-multilib g++-multilib gcc-mingw-w64-x86-64 g++-mingw-w64-x86-64 gcc-mingw-w64-i686 g++-mingw-w64-i686 libfreetype-dev libegl-dev libgles-dev libexpat1-dev libffi-dev libxml2-dev util-linux procps cpio wabt > /tmp/apt.log 2>&1 || { bad "tools: $(tail -5 /tmp/apt.log)"; exit 1; }
wget -qO- https://apt.llvm.org/llvm-snapshot.gpg.key | gpg --dearmor > /usr/share/keyrings/llvm.gpg
echo "deb [signed-by=/usr/share/keyrings/llvm.gpg] https://apt.llvm.org/bookworm/ llvm-toolchain-bookworm-22 main" > /etc/apt/sources.list.d/llvm.list
{ apt-get -qq update && apt-get -qq install -y --no-install-recommends clang-22 lld-22 llvm-22 llvm-22-dev libclang-22-dev zlib1g-dev libzstd-dev; } > /tmp/apt.log 2>&1 || { bad "clang: $(tail -5 /tmp/apt.log)"; exit 1; }
# gex was written where all system headers stand in /usr/include itself; Debian keeps some in a folder for the processor
for f in /usr/include/x86_64-linux-gnu/*; do [ -e "/usr/include/${f##*/}" ] || ln -s "$f" "/usr/include/${f##*/}"; done; [ -e /usr/include/gnu/stubs-32.h ] || echo '/* none */' > /usr/include/gnu/stubs-32.h
printf '#include <limits.h>\n#include <stdint.h>\n#include <linux/types.h>\n#include <asm/unistd.h>\nint x = INT_MAX;\n' > /tmp/h.c; for a in wasm32 wasm64; do "/usr/lib/llvm-22/bin/clang" --target=$a-unknown-unknown -c /tmp/h.c -o /tmp/h.o 2>/tmp/h.log || echo "::warning::headers for $a: $(tr '\n' ' ' < /tmp/h.log | cut -c1-600)"; done
export PATH=/usr/lib/llvm-22/bin:$PATH; git config --global --add safe.directory '*'
say "$(nproc) threads, $(free -g | awk '/Mem/{print $2}') GB, $(df -h / | awk 'END{print $4}') free, $(clang --version | head -1), $(x86_64-w64-mingw32-gcc --version | head -1)"
set -e
mkdir -p ~/.cache/gex ~/emcc /src && cd /src && git init -q . && git fetch -q --depth 1 https://github.com/HeyPuter/gex.git $C && git checkout -q $C
V=$(sed -n 's/^EMSCRIPTEN_VERSION *:= *//p' toolchain/pins); cd ~/emcc && git init -q . && git config core.sparseCheckout true && echo 'system/lib/compiler-rt/' > .git/info/sparse-checkout
git fetch -q --depth 1 --filter=blob:none https://github.com/emscripten-core/emscripten.git refs/tags/$V && git checkout -q FETCH_HEAD
export GEX_CRT_SRC=~/emcc/system/lib/compiler-rt/lib/builtins; [ -d "$GEX_CRT_SRC" ] || { bad "no compiler-rt at $V"; exit 1; }
cd /src; set +e
[ -d ~/.cache/gex/out ] && ln -sfn ~/.cache/gex/out out || { mkdir -p ~/.cache/gex/out; ln -sfn ~/.cache/gex/out out; }
timeout -k 60 "${1}m" make wine-x64 JOBS=$(nproc) > /result/logs/make.log 2>&1; r=$?
find ~/.cache/gex -name "*.log" -size +0 -newer /tmp/apt.log 2>/dev/null | while read -r f; do tail -c 60000 "$f" > "/result/logs/$(echo "${f#$HOME/.cache/gex/}" | tr / _)"; done
if [ $r = 124 ] || [ $r = 137 ]; then say "time is up; the next part goes on from here: $(tail -3 /result/logs/make.log)"; exit 0; fi
if [ $r != 0 ]; then bad "the build stopped ($r): $(tail -12 /result/logs/make.log)"; exit 1; fi
. out/wine-x64.env; say "$(cat out/wine-x64.env)"
mkdir -p /result/out; cp out/wine-x64.env /result/out/; cp -r wine/session.reg wine/wine64-session.reg wine/game-session.reg /result/out/ 2>/dev/null
tar -C "$(dirname "$WINE64_DIST")" --transform "s,^$(basename "$WINE64_DIST"),dist," -c "$(basename "$WINE64_DIST")" | zstd -q -19 -T0 | split -b 90m - /result/out/dist.tar.zst.
tar -C "$(dirname "$WINE64_PREFIX")" --transform "s,^$(basename "$WINE64_PREFIX"),prefix," -c "$(basename "$WINE64_PREFIX")" | zstd -q -19 -T0 | split -b 90m - /result/out/prefix.tar.zst.
(cd /result/out && sha256sum * > SHA256SUMS); cp "$here/README.md" /result/out/README.md
say "done: $(du -sh "$WINE64_DIST" "$WINE64_PREFIX" | tr '\n' ' ') packed $(ls -l /result/out | awk '{print $9, $5}' | tr '\n' ' ')"; echo done=yes >> "$GITHUB_OUTPUT"
