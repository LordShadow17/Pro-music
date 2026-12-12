plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val defaultDashboardUrl = (project.findProperty("DASHBOARD_URL") as String?)
    ?.trim()
    ?.takeIf { it.isNotEmpty() }
    ?: "https://ais-pre-v2r523pk5hgbo7caw7pg4g-12381465523.asia-east1.run.app"

android {
    namespace = "app.freebleed.dashboard"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.freebleed.dashboard"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.2.0"

        buildConfigField(
            "String",
            "DEFAULT_DASHBOARD_URL",
            "\"${defaultDashboardUrl.replace("\"", "\\\"")}\""
        )
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            applicationIdSuffix = ""
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("com.google.android.material:material:1.12.0")
}
