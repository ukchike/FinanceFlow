package com.financeflow.app;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Posts JSON to the user's sync relay (https only). Full build only. */
final class SyncClient {
    static final boolean AVAILABLE = true;
    private SyncClient() {}

    /** Returns the server's JSON body, or {"ok":false,"error":"network",...} when unreachable. */
    static String post(String url, String json) {
        HttpURLConnection c = null;
        try {
            if (url == null || !url.startsWith("https://")) return err("insecure", "Server URL must start with https://");
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setRequestMethod("POST");
            c.setConnectTimeout(12000);
            c.setReadTimeout(25000);
            c.setDoOutput(true);
            c.setRequestProperty("content-type", "application/json");
            byte[] data = json.getBytes(StandardCharsets.UTF_8);
            try (OutputStream o = c.getOutputStream()) { o.write(data); }
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in == null) return err("network", "HTTP " + code);
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) { b.write(buf, 0, n); if (b.size() > 4 * 1024 * 1024) return err("too_large", "Response too large"); }
            String s = b.toString("UTF-8");
            return s.startsWith("{") ? s : err("bad_response", "Not a FinanceFlow server");
        } catch (Exception e) {
            return err("network", "Can't reach the server");
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private static String err(String code, String msg) {
        return "{\"ok\":false,\"error\":\"" + code + "\",\"message\":\"" + msg + "\"}";
    }
}
