package com.financeflow.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Shared plumbing for the home-screen widgets. The app pushes one JSON snapshot (see
 * syncWidgetDataRaw in index.html) and every widget variant renders its own slice of it.
 * Widgets can't run the WebView, so they show "as of the last time the app saved".
 */
abstract class WidgetBase extends AppWidgetProvider {
    static final String JSON_KEY = "data_json";
    static final int GREEN = Color.parseColor("#22c55e");
    static final int RED = Color.parseColor("#ef4444");
    static final int AMBER = Color.parseColor("#f59e0b");
    static final int TEXT = Color.parseColor("#f2f2f5");

    abstract int layout();

    abstract void bind(Context ctx, RemoteViews v, JSONObject d, int widgetId);

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) render(context, mgr, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager mgr, int id, android.os.Bundle opts) {
        render(context, mgr, id);
    }

    private void render(Context ctx, AppWidgetManager mgr, int id) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), layout());
        JSONObject d = data(ctx);
        try {
            bind(ctx, v, d, id);
        } catch (Exception ignored) {
        }
        open(ctx, v, R.id.widget_root, id, null);
        mgr.updateAppWidget(id, v);
    }

    void updateAll(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        for (int id : mgr.getAppWidgetIds(new ComponentName(ctx, getClass()))) render(ctx, mgr, id);
    }

    static void refreshAll(Context ctx) {
        new WidgetSmall().updateAll(ctx);
        new WidgetLeft().updateAll(ctx);
        new WidgetStats().updateAll(ctx);
        new WidgetBudgets().updateAll(ctx);
        new WidgetRecent().updateAll(ctx);
        new WidgetAccounts().updateAll(ctx);
        new WidgetQuickadd().updateAll(ctx);
    }

    static JSONObject data(Context ctx) {
        try {
            String s = ctx.getSharedPreferences(BalanceWidgetProvider.PREFS, Context.MODE_PRIVATE).getString(JSON_KEY, "");
            return s.isEmpty() ? new JSONObject() : new JSONObject(s);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    /** Tap target: opens the app, optionally straight into an action ("addtx", "addincome", "budgets", "stats"...). */
    void open(Context ctx, RemoteViews v, int viewId, int widgetId, String action) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (action != null) i.putExtra(MainActivity.EXTRA_SHORTCUT_ACTION, action);
        int req = (getClass().getName() + widgetId + action + viewId).hashCode();
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_IMMUTABLE : 0);
        v.setOnClickPendingIntent(viewId, PendingIntent.getActivity(ctx, req, i, flags));
    }

    static void text(RemoteViews v, int id, String s) {
        v.setTextViewText(id, s == null ? "" : s);
    }

    static int idOf(Context ctx, String name) {
        return ctx.getResources().getIdentifier(name, "id", ctx.getPackageName());
    }

    /** Progress bar with a red overlay once usage passes 100%. */
    static void bar(Context ctx, RemoteViews v, String prefix, int pct) {
        int safe = Math.max(0, pct);
        int barId = idOf(ctx, prefix + "_bar"), redId = idOf(ctx, prefix + "_red");
        v.setProgressBar(barId, 100, Math.min(100, safe), false);
        v.setViewVisibility(redId, safe >= 100 ? android.view.View.VISIBLE : android.view.View.GONE);
        if (safe >= 100) v.setProgressBar(redId, 100, 100, false);
    }

    static boolean locked(JSONObject d) {
        return d.optBoolean("locked", false);
    }

    static int pctColor(int pct) {
        return pct >= 100 ? RED : pct >= 80 ? AMBER : TEXT;
    }

    static JSONArray arr(JSONObject d, String k) {
        JSONArray a = d.optJSONArray(k);
        return a == null ? new JSONArray() : a;
    }
}
