package com.financeflow.app;

/** Standard build has no INTERNET permission, so sharing is unavailable. */
final class SyncClient {
    static final boolean AVAILABLE = false;
    private SyncClient() {}
    static String post(String url, String json) {
        return "{\"ok\":false,\"error\":\"unavailable\",\"message\":\"Sharing needs the Full app\"}";
    }
}
