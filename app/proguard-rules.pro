# Add project specific ProGuard rules here.
-keep class com.cliniq.app.** { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
