package com.financeflow.app;

import android.content.Context;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class WidgetQuickadd extends WidgetBase {
    @Override
    int layout() { return R.layout.widget_quickadd; }

    @Override
    void bind(Context ctx, RemoteViews v, JSONObject d, int id) {
        open(ctx, v, R.id.q_exp, id, "addtx");
        open(ctx, v, R.id.q_inc, id, "addincome");
        open(ctx, v, R.id.q_bud, id, "budgets");
        open(ctx, v, R.id.q_stats, id, "stats");
    }
}
