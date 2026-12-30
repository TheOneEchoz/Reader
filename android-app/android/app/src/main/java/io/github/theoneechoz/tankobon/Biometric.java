package io.github.theoneechoz.tankobon;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.annotation.RequiresApi;

import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;

import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.concurrent.Executor;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * "Fingerprint or face" of the page. A key stays in the phone's keystore and only works right after a strong fingerprint or
 * face check. It locks a secret made here; the page stores the locked secret and gets the secret back after the check.
 * A finger or face that is added later makes the key useless, so it cannot be used to get in.
 */
final class Biometric {
    private static final String STORE = "AndroidKeyStore";

    private Biometric() {}

    /** Is there something strong enough, and is it set up? */
    static boolean available(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false;
        KeyguardManager kg = c.getSystemService(KeyguardManager.class);
        if (kg == null || !kg.isDeviceSecure()) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            BiometricManager m = c.getSystemService(BiometricManager.class);
            return m != null && m.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS;
        }
        return c.getPackageManager().hasSystemFeature(PackageManager.FEATURE_FINGERPRINT);
    }

    static void drop(String name) {
        try {
            KeyStore ks = KeyStore.getInstance(STORE);
            ks.load(null);
            ks.deleteEntry(name);
        } catch (Exception ignored) {
            // it was not there
        }
    }

    @RequiresApi(Build.VERSION_CODES.P)
    static void make(Activity a, PluginCall call, String name) throws Exception {
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        g.init(new KeyGenParameterSpec.Builder(name, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true)
            .build());
        SecretKey key = g.generateKey();
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, key);
        ask(a, call, c, done -> {
            byte[] secret = new byte[32];
            new SecureRandom().nextBytes(secret);
            JSObject r = new JSObject();
            r.put("data", b64(done.doFinal(secret)));
            r.put("iv", b64(done.getIV()));
            r.put("secret", b64(secret));
            return r;
        });
    }

    @RequiresApi(Build.VERSION_CODES.P)
    static void open(Activity a, PluginCall call, String name, String iv, String data) throws Exception {
        KeyStore ks = KeyStore.getInstance(STORE);
        ks.load(null);
        SecretKey key = (SecretKey) ks.getKey(name, null);
        if (key == null) throw new Exception("the key is gone");
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
        final byte[] locked = Base64.decode(data, Base64.NO_WRAP);
        ask(a, call, c, done -> {
            JSObject r = new JSObject();
            r.put("secret", b64(done.doFinal(locked)));
            return r;
        });
    }

    private interface Then { JSObject with(Cipher c) throws Exception; }

    private static String b64(byte[] b) { return Base64.encodeToString(b, Base64.NO_WRAP); }

    @RequiresApi(Build.VERSION_CODES.P)
    private static void ask(Activity a, PluginCall call, Cipher c, Then then) {
        Executor ui = a.getMainExecutor();
        BiometricPrompt.Builder b = new BiometricPrompt.Builder(a)
            .setTitle("Tankōbon")
            .setNegativeButton("Use the password", ui, (d, w) -> call.reject("cancelled", "cancelled"));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        b.build().authenticate(new BiometricPrompt.CryptoObject(c), new CancellationSignal(), ui, new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) {
                try {
                    call.resolve(then.with(r.getCryptoObject().getCipher()));
                } catch (Exception e) {
                    call.reject("failed", "failed");
                }
            }

            @Override
            public void onAuthenticationError(int code, CharSequence text) {
                boolean stopped = code == BiometricPrompt.BIOMETRIC_ERROR_CANCELED || code == BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED;
                call.reject(stopped ? "cancelled" : String.valueOf(text), stopped ? "cancelled" : "failed");
            }
        });
    }
}
