package com.personal.filehub;

import android.app.Activity;
import android.content.Context;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.text.*;
import android.view.*;
import android.view.accessibility.AccessibilityManager;
import android.widget.*;

/** Feedback overlays content above the measured navigation bar instead of changing layout height. */
final class OverlayFeedback {
 private final Handler handler=new Handler(Looper.getMainLooper());
 private final LinearLayout bar;
 private final TextView message,error;
 private boolean showingError;
 private final Runnable dismiss;
 OverlayFeedback(Activity activity,FrameLayout host,View navigation,TextView error,int ink,int surface,int border){
  this.error=error;float density=activity.getResources().getDisplayMetrics().density;int gap=Math.round(12*density);
  bar=new LinearLayout(activity);bar.setOrientation(LinearLayout.HORIZONTAL);bar.setGravity(Gravity.CENTER_VERTICAL);bar.setPadding(gap,gap,gap,gap);bar.setVisibility(View.GONE);bar.setElevation(8*density);
  dismiss=()->{if(!showingError)bar.setVisibility(View.GONE);};
  GradientDrawable shape=new GradientDrawable();shape.setColor(surface);shape.setCornerRadius(12*density);shape.setStroke(Math.max(1,Math.round(density)),border);bar.setBackground(shape);
  message=new TextView(activity);message.setTextColor(ink);message.setTextSize(15);message.setMaxLines(6);message.setEllipsize(TextUtils.TruncateAt.END);message.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);bar.addView(message,new LinearLayout.LayoutParams(0,-2,1));
  Button close=new Button(activity);close.setText("Dismiss");close.setAllCaps(false);close.setMinHeight(Math.round(48*density));close.setOnClickListener(v->{handler.removeCallbacks(dismiss);if(showingError)error.setText("");bar.setVisibility(View.GONE);});bar.addView(close);
  FrameLayout.LayoutParams params=new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM);params.leftMargin=gap;params.rightMargin=gap;params.bottomMargin=gap;host.addView(bar,params);
  View.OnLayoutChangeListener measure=(v,l,t,r,b,ol,ot,or,ob)->{int[] nav=new int[2],root=new int[2];navigation.getLocationOnScreen(nav);host.getLocationOnScreen(root);FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)bar.getLayoutParams();int bottom=Math.max(gap,host.getHeight()-(nav[1]-root[1])+gap);if(p.bottomMargin!=bottom){p.bottomMargin=bottom;bar.setLayoutParams(p);}};
  navigation.addOnLayoutChangeListener(measure);host.addOnLayoutChangeListener(measure);
  error.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence s,int start,int count,int after){}public void onTextChanged(CharSequence s,int start,int before,int count){handler.removeCallbacks(dismiss);if(s.length()>0){showingError=true;message.setText(s);bar.setVisibility(View.VISIBLE);}else if(showingError){showingError=false;bar.setVisibility(View.GONE);}}public void afterTextChanged(Editable value){}});
 }
 void success(String value){if(error.length()>0)return;showingError=false;handler.removeCallbacks(dismiss);message.setText(value);bar.setVisibility(View.VISIBLE);AccessibilityManager accessibility=(AccessibilityManager)bar.getContext().getSystemService(Context.ACCESSIBILITY_SERVICE);int timeout=4000;if(Build.VERSION.SDK_INT>=29&&accessibility!=null)timeout=accessibility.getRecommendedTimeoutMillis(timeout,AccessibilityManager.FLAG_CONTENT_TEXT|AccessibilityManager.FLAG_CONTENT_CONTROLS);handler.postDelayed(dismiss,timeout);}
 void close(){handler.removeCallbacksAndMessages(null);}
}
