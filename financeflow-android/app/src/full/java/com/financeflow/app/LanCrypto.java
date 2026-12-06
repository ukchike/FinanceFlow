package com.financeflow.app;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Message protection for the Wi-Fi editor. The desktop page runs on plain http:// on the LAN, where
 * browsers disable WebCrypto, so both sides use the same small construction built only on SHA-256:
 * keys derive from a random pairing code (80 bits, shown on the phone, never sent over the network),
 * the body is XORed with a SHA-256 counter-mode keystream, and encrypt-then-MAC with HMAC-SHA256
 * binds direction, path, time and nonces. Pure Java so it can be tested off-device.
 */
final class LanCrypto {
    static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
    final byte[] encKey, macKey;

    LanCrypto(String code) {
        byte[] k = sha(("ffwifi-v1:" + normalize(code)).getBytes(StandardCharsets.UTF_8));
        encKey = sha(k, "enc".getBytes(StandardCharsets.UTF_8));
        macKey = sha(k, "mac".getBytes(StandardCharsets.UTF_8));
    }

    static String newCode() {
        SecureRandom r = new SecureRandom();
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < 16; i++) {
            if (i > 0 && i % 4 == 0) b.append('-');
            b.append(ALPHABET.charAt(r.nextInt(ALPHABET.length())));
        }
        return b.toString();
    }

    static String normalize(String code) {
        return code == null ? "" : code.toUpperCase(java.util.Locale.US).replaceAll("[^A-Z0-9]", "");
    }

    static byte[] sha(byte[]... parts) {
        try {
            MessageDigest d = MessageDigest.getInstance("SHA-256");
            for (byte[] p : parts) d.update(p);
            return d.digest();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    byte[] xor(byte[] data, char dir, byte[] nonce) {
        byte[] out = new byte[data.length];
        byte[] ctr = new byte[4];
        byte[] d = new byte[]{(byte) dir};
        for (int block = 0, off = 0; off < data.length; block++, off += 32) {
            ctr[0] = (byte) (block >>> 24); ctr[1] = (byte) (block >>> 16); ctr[2] = (byte) (block >>> 8); ctr[3] = (byte) block;
            byte[] ks = sha(encKey, d, nonce, ctr);
            for (int i = 0; i < 32 && off + i < data.length; i++) out[off + i] = (byte) (data[off + i] ^ ks[i]);
        }
        return out;
    }

    String mac(String msg) {
        try {
            Mac m = Mac.getInstance("HmacSHA256");
            m.init(new SecretKeySpec(macKey, "HmacSHA256"));
            return hex(m.doFinal(msg.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    static boolean same(String a, String b) {
        return a != null && b != null && MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
    }

    private static final char[] B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".toCharArray();

    // Own base64 so this runs on Android 5+ (java.util.Base64 needs API 26).
    static String b64e(byte[] d) {
        StringBuilder s = new StringBuilder((d.length + 2) / 3 * 4);
        for (int i = 0; i < d.length; i += 3) {
            int b = (d[i] & 0xff) << 16 | (i + 1 < d.length ? (d[i + 1] & 0xff) << 8 : 0) | (i + 2 < d.length ? d[i + 2] & 0xff : 0);
            s.append(B64[b >>> 18 & 63]).append(B64[b >>> 12 & 63]).append(i + 1 < d.length ? B64[b >>> 6 & 63] : '=').append(i + 2 < d.length ? B64[b & 63] : '=');
        }
        return s.toString();
    }

    static byte[] b64d(String s) {
        int[] v = new int[128];
        java.util.Arrays.fill(v, -1);
        for (int i = 0; i < 64; i++) v[B64[i]] = i;
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream(s.length() * 3 / 4);
        int acc = 0, bits = 0;
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (ch == '=') break;
            if (ch >= 128 || v[ch] < 0) throw new IllegalArgumentException("bad base64");
            acc = acc << 6 | v[ch];
            bits += 6;
            if (bits >= 8) { bits -= 8; out.write(acc >>> bits & 0xff); }
        }
        return out.toByteArray();
    }

    static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x & 0xff));
        return s.toString();
    }

    static byte[] unhex(String h) {
        if (h == null || h.length() % 2 != 0 || !h.matches("[0-9a-f]*")) return null;
        byte[] out = new byte[h.length() / 2];
        for (int i = 0; i < out.length; i++) out[i] = (byte) Integer.parseInt(h.substring(i * 2, i * 2 + 2), 16);
        return out;
    }

    /** Request: returns plaintext, or null when the MAC, time window or nonce check fails. */
    String open(String path, long t, String nonceHex, String cB64, String macHex) {
        String expected = mac("q|" + path + "|" + t + "|" + nonceHex + "|" + cB64);
        if (!same(expected, macHex)) return null;
        byte[] nonce = unhex(nonceHex);
        if (nonce == null || nonce.length != 16) return null;
        return new String(xor(b64d(cB64), 'q', nonce), StandardCharsets.UTF_8);
    }

    /** Response bound to the request nonce. Returns {n, c, m}. */
    String[] seal(String reqNonceHex, String plain) {
        byte[] nonce = new byte[16];
        new SecureRandom().nextBytes(nonce);
        String n = hex(nonce);
        String c = b64e(xor(plain.getBytes(StandardCharsets.UTF_8), 's', nonce));
        return new String[]{n, c, mac("s|" + reqNonceHex + "|" + n + "|" + c)};
    }
}
