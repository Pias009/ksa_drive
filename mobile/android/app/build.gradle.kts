import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Push messages (Firebase): only when the file from the Firebase console is there. See mobile/README.md.
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")

// The Play Store key: android/key.properties (never committed) with storeFile, storePassword, keyAlias, keyPassword.
val playKey = Properties().apply {
    val f = rootProject.file("key.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "site.goti.goti"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        isCoreLibraryDesugaringEnabled = true // needed by flutter_local_notifications
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "site.goti.goti"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        if (!playKey.isEmpty) {
            create("play") {
                storeFile = file(playKey.getProperty("storeFile"))
                storePassword = playKey.getProperty("storePassword")
                keyAlias = playKey.getProperty("keyAlias")
                keyPassword = playKey.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            // without key.properties: the debug key, so `flutter run --release` works on any computer
            signingConfig = signingConfigs.findByName("play") ?: signingConfigs.getByName("debug")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")
}
