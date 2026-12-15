package com.personal.filehub;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.widget.*;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.ResultPoint;
import com.journeyapps.barcodescanner.*;
import java.util.Collections;
import java.util.List;

/** Camera frames are decoded locally and are never saved or uploaded. */
public final class QrScanActivity extends Activity {
 private BarcodeView scanner;
 private TextView status;
 private Button retry;
 private boolean resumed,permissionAsked,retryRequired;
 private int ink,muted;

 @Override public void onCreate(Bundle saved) {
  boolean dark=(getResources().getConfiguration().uiMode&Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
  setTheme(dark?android.R.style.Theme_Material_NoActionBar:android.R.style.Theme_Material_Light_NoActionBar);
  super.onCreate(saved);
  ink=Color.parseColor(dark?"#EDF2F7":"#21313D");muted=Color.parseColor(dark?"#B6C4D0":"#576879");
  int background=Color.parseColor(dark?"#17212A":"#F4F6F8");
  permissionAsked=saved!=null&&saved.getBoolean("permissionAsked");
  retryRequired=saved!=null&&saved.getBoolean("retryRequired");
  ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setBackgroundColor(background);
  LinearLayout content=new LinearLayout(this);content.setOrientation(LinearLayout.VERTICAL);content.setPadding(dp(20),dp(20),dp(20),dp(24));scroll.addView(content);
  label(content,"Scan pairing QR",24,true);
  label(content,"On your Windows PC, enable transfers and choose Show pairing QR. Keep both devices on the same private network.",16,false);
  scanner=new BarcodeView(this);
  scanner.setDecoderFactory(new DefaultDecoderFactory(Collections.singletonList(BarcodeFormat.QR_CODE)));
  scanner.setContentDescription("Camera preview for a File Hub pairing QR code");
  int height=Math.max(dp(140),Math.min(dp(300),(int)(getResources().getDisplayMetrics().heightPixels*0.4)));
  LinearLayout.LayoutParams preview=new LinearLayout.LayoutParams(-1,height);preview.topMargin=dp(16);preview.bottomMargin=dp(16);content.addView(scanner,preview);
  status=label(content,"Point the camera at the whole QR code. You will compare pairing codes next.",16,false);
  status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
  scanner.addStateListener(new CameraPreview.StateListener(){
   public void previewSized(){} public void previewStarted(){} public void previewStopped(){} public void cameraClosed(){}
   public void cameraError(Exception e){showRetry("Camera unavailable. Close other camera apps and try again, or connect by address.","Try camera again");}
  });
  retry=button(content,"Allow camera",()->{
   if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED){retryRequired=false;startPreview();}
   else if(permissionAsked&&!shouldShowRequestPermissionRationale(Manifest.permission.CAMERA))startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));
   else requestCamera();
  });
  retry.setVisibility(View.GONE);
  button(content,"Cancel scan",this::finish);
  if(android.os.Build.VERSION.SDK_INT>=30){getWindow().setDecorFitsSystemWindows(false);scroll.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(0,insets.getSystemWindowInsetTop(),0,insets.getSystemWindowInsetBottom());return insets;});}
  getWindow().setStatusBarColor(background);getWindow().setNavigationBarColor(background);
  if(!dark)getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  setContentView(scroll);
  if(!getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)){
   scanner.setVisibility(View.GONE);status.setText("No camera is available. Cancel and connect by address instead.");
  }else if(checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED){
   if(!permissionAsked)requestCamera();else showPermissionHelp();
  }else if(retryRequired)showRetry("Ready to scan again. Only File Hub pairing QR codes are accepted.","Scan again");
 }
 private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
 private TextView label(LinearLayout parent,String text,int size,boolean bold){TextView v=new TextView(this);v.setText(text);v.setTextSize(size);v.setTextColor(bold?ink:muted);if(bold)v.setTypeface(null,android.graphics.Typeface.BOLD);v.setPadding(0,dp(4),0,dp(8));parent.addView(v);return v;}
 private Button button(LinearLayout parent,String text,Runnable action){Button b=new Button(this);b.setText(text);b.setAllCaps(false);b.setMinHeight(dp(48));b.setOnClickListener(v->action.run());parent.addView(b,new LinearLayout.LayoutParams(-1,-2));return b;}
 private void requestCamera(){permissionAsked=true;requestPermissions(new String[]{Manifest.permission.CAMERA},71);}
 private void showPermissionHelp(){status.setText("Camera access is needed to scan. Allow camera access, or cancel and connect by address.");retry.setText(shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)?"Allow camera":"Open camera settings");retry.setVisibility(View.VISIBLE);}
 private void showRetry(String message,String title){retryRequired=true;scanner.pause();status.setText(message);retry.setText(title);retry.setVisibility(View.VISIBLE);}
 private void startPreview(){
  if(!resumed||retryRequired||isFinishing()||!getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)||checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED)return;
  retry.setVisibility(View.GONE);status.setText("Point the camera at the whole QR code. You will compare pairing codes next.");
  scanner.decodeSingle(new BarcodeCallback(){
   public void barcodeResult(BarcodeResult result){
    try{String payload=result.getText();PairingQr.parse(payload,System.currentTimeMillis());scanner.pause();setResult(RESULT_OK,new Intent().putExtra("pairingQr",payload));finish();}
    catch(Exception e){showRetry(e.getMessage()==null?"Unreadable pairing QR code. Show a new code on your PC.":e.getMessage(),"Scan again");}
   }
   public void possibleResultPoints(List<ResultPoint> points){}
  });
  scanner.resume();
 }
 @Override protected void onResume(){super.onResume();resumed=true;if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)startPreview();}
 @Override protected void onPause(){resumed=false;scanner.pause();super.onPause();}
 @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){super.onRequestPermissionsResult(request,permissions,grants);if(request!=71)return;if(grants.length>0&&grants[0]==PackageManager.PERMISSION_GRANTED)startPreview();else showPermissionHelp();}
 @Override protected void onSaveInstanceState(Bundle out){out.putBoolean("permissionAsked",permissionAsked);out.putBoolean("retryRequired",retryRequired);super.onSaveInstanceState(out);}
}
