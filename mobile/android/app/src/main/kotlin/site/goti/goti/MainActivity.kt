package site.goti.goti

import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Flutter plays Android's click for every button through this view: goti's buttons make no sound
        window.decorView.isSoundEffectsEnabled = false
    }
}
