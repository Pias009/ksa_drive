package site.goti.goti

import android.content.Intent
import android.media.AudioAttributes
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Flutter plays Android's click for every button through this view: goti's buttons make no sound
        window.decorView.isSoundEffectsEnabled = false
    }

    // lib/core/phone.dart
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "goti/phone").setMethodCallHandler { call, result ->
            when (call.method) {
                "buzz" -> {
                    buzz((call.arguments as List<*>).map { (it as Number).toLong() }.toLongArray())
                    result.success(null)
                }
                "battery" -> result.success(openBatterySettings())
                else -> result.notImplemented()
            }
        }
    }

    /** [pattern]: wait, buzz, wait, buzz… in milliseconds. Every buzz at full strength where the phone can set it. */
    @Suppress("DEPRECATION")
    private fun buzz(pattern: LongArray) {
        val vibrator = getSystemService(VIBRATOR_SERVICE) as? Vibrator ?: return
        val use = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val strength = IntArray(pattern.size) { if (it % 2 == 1) 255 else 0 }
            vibrator.vibrate(VibrationEffect.createWaveform(pattern, strength, -1), use)
        } else {
            vibrator.vibrate(pattern, -1, use)
        }
    }

    private fun openBatterySettings() = try {
        startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        true
    } catch (e: Exception) {
        false
    }
}
