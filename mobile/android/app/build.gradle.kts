plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
    id("com.google.gms.google-services")
}

android {
    namespace = "online.gamecon.gamecon"
    // flutter_local_notifications і androidx.core 1.19 збираються лише з API 37; targetSdk це не змінює.
    compileSdk = maxOf(flutter.compileSdkVersion, 37)
    ndkVersion = flutter.ndkVersion

    compileOptions {
        // flutter_local_notifications (push у відкритому застосунку) потребує desugaring.
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "online.gamecon.app"
        minSdk = 26
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    // Дві збірки з одного коду: phone (телефони й планшети) і wear (годинники Wear OS у Google Play).
    // Wear — той самий applicationId, свій маніфест (src/wear) і свій versionCode (+100000), щоб у Play
    // обидві лежали в одному застосунку, не перетинаючись номерами. Збірка: --flavor wear --dart-define=GC_WEAR=true.
    flavorDimensions += "form"
    productFlavors {
        create("phone") {
            dimension = "form"
            isDefault = true
        }
        create("wear") {
            dimension = "form"
            versionCode = 100000 + flutter.versionCode
            minSdk = 30
        }
    }

    signingConfigs {
        create("release") {
            val store = System.getenv("GAMECON_STORE_FILE")
            if (!store.isNullOrBlank()) {
                storeFile = file(store)
                storePassword = System.getenv("GAMECON_STORE_PASSWORD")
                keyAlias = System.getenv("GAMECON_KEY_ALIAS")
                keyPassword = System.getenv("GAMECON_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            signingConfig = if (System.getenv("GAMECON_STORE_FILE").isNullOrBlank()) {
                signingConfigs.getByName("debug")
            } else {
                signingConfigs.getByName("release")
            }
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
    add("phoneImplementation", "androidx.credentials:credentials:1.5.0")
    add("phoneImplementation", "androidx.credentials:credentials-play-services-auth:1.5.0")
    // Play Integrity: сигнал антиспаму під час входу й реєстрації (AppIntegrity.kt).
    add("phoneImplementation", "com.google.android.play:integrity:1.7.0")
    // Оновлення збірки з Google Play його ж засобами (AppUpdates.kt).
    add("phoneImplementation", "com.google.android.play:app-update:2.1.0")
    // Стікер із фото: вирізання на телефоні. Сама модель — у сервісах Google Play, застосунок росте менш ніж на 1 МБ.
    add("phoneImplementation", "com.google.android.gms:play-services-mlkit-subject-segmentation:16.0.0-beta1")
    add("wearImplementation", "androidx.wear.tiles:tiles:1.4.1")
    add("wearImplementation", "androidx.wear.protolayout:protolayout:1.2.1")
    add("wearImplementation", "com.google.guava:guava:33.4.8-android")
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")
    // «Граю в…» з телефона: фонова перевірка гри на екрані раз на 15 хвилин.
    implementation("androidx.work:work-runtime-ktx:2.10.0")
}
