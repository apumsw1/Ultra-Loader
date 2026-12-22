package com.apumsw1.ultraloader
 
import android.Manifest
import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.app.Activity
import android.app.ActivityManager
import android.app.AlertDialog
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.view.animation.AccelerateDecelerateInterpolator
import android.content.pm.PackageManager
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.TrafficStats
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.*
import android.widget.*
import android.widget.Toast
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets
import java.util.Locale
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class MainActivity : AppCompatActivity() {

    companion object {
        private const val TAG = "UltraLoaderFlow"

        private const val UPDATE_API =
            "https://ultra-loader.ultraloader.workers.dev/api/update"

        private const val FLASH_API =
            "https://ultra-loader.ultraloader.workers.dev/api/flash"

        private const val VPN_PACKAGE =
            "com.fast.free.unblock.thunder.vpn"

        private const val VPN_RETURN_LOGOUT_DELAY_MS = 3000L
        private const val VPN_LOGOUT_FALLBACK_TIMEOUT_MS = 120_000L
        private const val LOGOUT_SEARCH_TIMEOUT_MS = 60_000L
        private const val PORTAL_LOAD_WATCHDOG_MS = 10_000L

        private const val PREFS = "ultra_loader_secure"
        private const val KEY_ALIAS = "UltraLoaderCredentialKey"

        private const val ACTION_OPEN_PORTAL =
            "com.apumsw1.ultraloader.OPEN_PORTAL"

        private const val ACTION_WIFI_PORTAL_DETECTED =
            "com.apumsw1.ultraloader.WIFI_PORTAL_DETECTED"
    }

private enum class Stage {
    IDLE,
    LOGIN,
    CHECK_LOGIN,
    DETECT_LOGOUT,
    WAIT_VPN,
    LOGOUT,
    VERIFY_LOGOUT,
    WAIT_SECOND_LOGIN,
    CHECK_INTERNET,
    FINISHED
}

private val cyan = Color.rgb(0, 225, 255)
private val green = Color.rgb(0, 235, 145)
private val red = Color.rgb(255, 65, 85)
private val dark = Color.rgb(4, 10, 25)
private val panel = Color.rgb(10, 24, 43)

private val handler = Handler(Looper.getMainLooper())
private val portalExecutor = Executors.newSingleThreadExecutor()
private val netCheckExecutor = Executors.newSingleThreadExecutor()
private val metadataExecutor = Executors.newFixedThreadPool(2)

@Volatile
private var workflowSessionId = 0L

private lateinit var root: LinearLayout
private lateinit var routerPanel: LinearLayout
private lateinit var routerSsidText: TextView
private lateinit var routerStatusText: TextView
private lateinit var status: TextView
private lateinit var internetStatus: TextView
private lateinit var activationStatus: TextView
private lateinit var userInput: EditText
private lateinit var passwordInput: EditText
private lateinit var notifAccessButton: Button
private lateinit var vpnAutoAccessButton: Button
private lateinit var saveLoginButton: Button
private lateinit var defaultAppButton: Button
private lateinit var startLoaderButton: Button
private lateinit var webView: WebView
private lateinit var webTitle: TextView
private lateinit var webViewStatusText: TextView
private lateinit var floatingConnectedBanner: LinearLayout
private var floatingMoveAnimator: ObjectAnimator? = null
private var floatingGlowAnimator: ValueAnimator? = null

private lateinit var ipDetails: TextView
private lateinit var licenseDetails: TextView
private lateinit var dataDetails: TextView
private lateinit var hackingTerminalView: HackingTerminalView
private lateinit var globeView: GlobeView
private lateinit var globeLocationDetails: TextView
private lateinit var cyberRadarView: CyberRadarView
private lateinit var radarStatusText: TextView
private lateinit var trafficGraphView: LiveTrafficGraphView
private lateinit var trafficSummaryText: TextView
private lateinit var clockText: TextView
private lateinit var secondLoginTimerStatus: TextView
private lateinit var secondLoginStageStatus: TextView

private var peakSpeedBps = 0L

private var dataBaselineRx = 0L
private var dataBaselineTx = 0L
private var lastRx = 0L
private var lastTx = 0L
private var dataUsageSupported = false

private var stage = Stage.IDLE
private var vpnOpened = false
private var vpnOpenedAtMs = 0L
private var vpnDialogShown = false
private var loginSubmitted = false
private var portalUrl = ""
private var portalNetwork: Network? = null
private var preservedWifiNetwork: Network? = null
private var activeWifiFingerprint: String? = null
private var detectedLogoutControl: DetectedLogoutControl? = null
private var awaitingLogoutPageReload = false
private var dashboardShown = false
private var appInitialized = false
private var isActivityInForeground = false
private var vpnConnectedConfirmed = false
private var startupPortalChecked = false

private val logoutStateLock = Any()
@Volatile private var vpnFallbackDeadlineElapsedMs = 0L
@Volatile private var logoutFallbackTriggered = false
@Volatile private var normalVpnLogoutStarted = false
@Volatile private var logoutStartedWhileBackgrounded = false
private var lastLogoutPageReloadTarget: String? = null

private var stepNotificationUrlDetected = false
private var stepOriginalPortalOpened = false
private var stepLoginCompleted = false
private var stepLogoutControlDetected = false
private var stepVpnConnectedConfirmed = false
private var stepReturnedFromVpnToWebView = false
private var stepLogoutVerified = false
private var stepSecondSignInCompleted = false
private var googlePageLoadedInWebView = false
private var realInternetProbeVerified = false
private var vpnReturnDelayPending = false
private var webViewPageProgress = 0
private var pendingWebViewState: Bundle? = null

private var activeSessionUrl: String? = null
private var activeDetectionType: String? = null
private var completedSessionUrl: String? = null
private var autoLaunchConsumedForWifiSession = false

private var secondLoginTimerStartedAt = 0L
private var secondLoginElapsedSeconds = 0L
private var secondLoginTimerRunning = false

private var autoLoginAttempts = 0
private var pageLoadingWaitCount = 0
private var portalLoadRetries = 0
private var loginVerifyAttempts = 0
private var logoutDetectAttempts = 0
private var logoutSearchAttempts = 0
private var logoutSearchStartedAt = 0L
private var lastLogoutPageReloadAt = 0L
private var logoutVerifyAttempts = 0
private var loginActionSearchAttempts = 0
private var secondFormSearchAttempts = 0
private var secondLoginButtonFound = false

private var logoutDetectRunning = false
private var logoutSearchRunning = false
private var logoutVerifyRunning = false
private var loginActionSearchRunning = false
private var secondFormCheckRunning = false
private var netCheckRunning = false
private var netWorkingVerified = false
private var netCheckPageHasError = false
private var netCheckRefreshAttempt = 0

private val googleCheckUrl = "https://www.google.com/"

private val portalDiscoveryRetryRunnable = Runnable {
    if (stage == Stage.LOGIN && portalUrl.isBlank() && !isFinishing && !isDestroyed) {
        discoverPortalUrl(workflowSessionId)
    }
}
private val portalLoadWatchdogRunnable = Runnable {
    if (stage == Stage.LOGIN && portalUrl.isNotBlank() && !loginSubmitted && !isFinishing && !isDestroyed) {
        Log.w(TAG, "Portal load watchdog fired for $portalUrl (progress=$webViewPageProgress)")
        tryAutoLogin()
    }
}
private val autoLoginRetryRunnable = Runnable { tryAutoLogin() }
private val checkLoginRunnable = Runnable { checkPortalLogin() }
private val detectLogoutRunnable = Runnable { detectLogoutControl() }
private val vpnWaitPollRunnable = Runnable {
    if (stage == Stage.WAIT_VPN && !isFinishing && !isDestroyed) {
        if (!logoutFallbackTriggered && hasVpnFallbackDeadlineExpired()) {
            checkAndTriggerVpnFallbackTimeout()
            return@Runnable
        }
        if (isVpnAutoConnectEnabled() && !logoutFallbackTriggered && !hasVpnFallbackDeadlineExpired()) {
            VpnAutomationBridge.extendArmIfNeeded()
        }
        checkVpnStatus()
    }
}
private val vpnFallbackTimeoutRunnable = Runnable {
    if (!isFinishing && !isDestroyed) {
        checkAndTriggerVpnFallbackTimeout()
    }
}
private val fallbackBackgroundLogoutRunnable = Runnable {
    if (!isFinishing && !isDestroyed &&
        logoutFallbackTriggered &&
        stage == Stage.LOGOUT &&
        !stepLogoutVerified &&
        !logoutSearchRunning &&
        !secondLoginTimerRunning
    ) {
        if (!isActivityInForeground) {
            logoutStartedWhileBackgrounded = true
        }
        if (logoutSearchStartedAt == 0L) {
            logoutSearchStartedAt = SystemClock.elapsedRealtime()
        }
        clickPortalLogout()
    }
}
private val vpnReturnLogoutDelayRunnable = Runnable {
    vpnReturnDelayPending = false
    if (stage == Stage.LOGOUT && isActivityInForeground && !isFinishing && !isDestroyed) {
        if (logoutFallbackTriggered) {
            return@Runnable
        }
        if (!isVpnConnected()) {
            if (hasVpnFallbackDeadlineExpired()) {
                triggerVpnTimeoutLogoutFallback()
            } else {
                onVpnStateChanged(false)
            }
        } else {
            Log.i(TAG, "Exact 3s post-VPN wait elapsed; starting 60s Logout loop")
            stepReturnedFromVpnToWebView = true
            logoutSearchStartedAt = SystemClock.elapsedRealtime()
            lastLogoutPageReloadAt = 0L
            lastLogoutPageReloadTarget = null
            clickPortalLogout()
        }
    }
}
private val logoutRetryRunnable = Runnable { clickPortalLogout() }
private val verifyLogoutRunnable = Runnable { verifyPortalLogout() }
private val secondLoginAgentRunnable = Runnable { clickPortalLoginAgent() }
private val secondFormCheckRunnable = Runnable { checkSecondLoginForm() }
private val liveNetCheckRunnable = Runnable { startLiveNetWorkingCheck() }

private val netCheckRefreshRunnable = Runnable {
    loadNextNetCheckPage()
}

private val netCheckPageTimeoutRunnable = Runnable {
    if (
        stage == Stage.CHECK_INTERNET &&
        !googlePageLoadedInWebView &&
        !netWorkingVerified &&
        !isFinishing &&
        !isDestroyed
    ) {
        if (::webView.isInitialized) {
            webView.stopLoading()
        }
        loadNextNetCheckPage()
    }
}

private var activationPopup: AlertDialog? = null
private var flashDialog: AlertDialog? = null
private var vpnDialog: AlertDialog? = null
private var portalLinkDialog: AlertDialog? = null
private var flashPopupChecked = false

private var connectivityManager: ConnectivityManager? = null
private var networkCallbackRegistered = false
private var wifiCallbackRegistered = false
private var vpnCallbackRegistered = false
private var wifiPortalReceiverRegistered = false
private var wifiFallbackTimeoutReceiverRegistered = false
private var wifiStateReceiverRegistered = false
private var systemBatteryReceiverRegistered = false
private var lastWifiCapabilities: NetworkCapabilities? = null
private var lastAutoTriggerAt = 0L
private var autoLoginLinkClicks = 0
private var lastLicenseNetworkState = false
private var lastIpFetchAt = 0L
private var lastKnownVpnForIp = false

private val terminalFeed = RealTerminalFeed(cyan, green, red)
private var preVpnPublicIp: String? = null
private var vpnPublicIp: String? = null
private var vpnConnectedWallMs: Long = 0L
private var vpnConnectedElapsedMs: Long = 0L
private var lastObservedVpnForTerminal: Boolean? = null
private var lastObservedTransportLabel: String? = null
private var lastObservedInternetValidated: Boolean? = null
private var lastBatteryPct: Int = -1
private var lastChargingLabel: String = ""
private var lastBatteryLowLogged: Boolean = false
private var extBrowserNoticeLogged: Boolean = false

private val wifiPortalReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
        if (intent?.action != ACTION_WIFI_PORTAL_DETECTED) return
        val detectedUrl = intent.getStringExtra("detected_url")
        val detectionType = intent.getStringExtra("detection_type")
        val detectedAt = intent.getLongExtra("detected_at", System.currentTimeMillis())
        handleDetectedPortalLaunch(detectedUrl, detectionType, detectedAt)
    }
}

private val vpnFallbackTimeoutReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
        if (intent?.action != PortalMonitorService.ACTION_VPN_FALLBACK_TIMEOUT) return
        handler.post {
            if (!isFinishing && !isDestroyed) {
                checkAndTriggerVpnFallbackTimeout()
            }
        }
    }
}

private val wifiStateReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
        handler.post {
            lastWifiCapabilities = null
            updateRouterInfo()
            refreshNetworkTelemetry(emitOnChange = true)
        }
    }
}

private val systemBatteryReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
        handler.post {
            when (intent?.action) {
                Intent.ACTION_POWER_CONNECTED -> {
                    refreshSystemMetrics(intent)
                    pushTerminalEvent("SYS: POWER CONNECTED (${terminalFeed.chargingStatus})", green)
                }
                Intent.ACTION_POWER_DISCONNECTED -> {
                    refreshSystemMetrics(intent)
                    pushTerminalEvent("SYS: POWER DISCONNECTED", cyan)
                }
                Intent.ACTION_BATTERY_LOW -> {
                    refreshSystemMetrics(intent)
                    if (!lastBatteryLowLogged) {
                        lastBatteryLowLogged = true
                        pushTerminalEvent("SYS: BATTERY LOW (${terminalFeed.batteryPercent}%)", red)
                    }
                }
                Intent.ACTION_BATTERY_OKAY -> {
                    lastBatteryLowLogged = false
                    refreshSystemMetrics(intent)
                    pushTerminalEvent("SYS: BATTERY OKAY (${terminalFeed.batteryPercent}%)", green)
                }
                else -> refreshSystemMetrics(intent)
            }
        }
    }
}

private fun resetForNewWifiSession(cm: ConnectivityManager?, newWifi: Network?, newFingerprint: String?) {
    Log.i(TAG, "Resetting portal session for Wi-Fi change ($activeWifiFingerprint -> $newFingerprint)")
    workflowSessionId++
    cancelWorkflowCallbacks()
    resetVpnFallbackState()
    PortalMonitorService.cancelVpnReturnNotification(this)
    cm?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }
    WifiNotificationListener.clearSessionState(this)
    NetworkStatusManager.resetPortalState()

    activeWifiFingerprint = newFingerprint
    preservedWifiNetwork = newWifi
    portalNetwork = newWifi
    portalUrl = ""
    activeSessionUrl = null
    activeDetectionType = null
    completedSessionUrl = null
    autoLaunchConsumedForWifiSession = false
    detectedLogoutControl = null
    clearPersistedLogoutControl()
    loginSubmitted = false
    awaitingLogoutPageReload = false
    netWorkingVerified = false
    dashboardShown = false
    googlePageLoadedInWebView = false
    realInternetProbeVerified = false
    startupPortalChecked = false
    stage = Stage.IDLE
    hideFloatingConnectedStatus()
    workflowStatus("WAITING FOR PORTAL")
    updateInternetStatus()

    if (newWifi != null && appInitialized && !isFinishing && !isDestroyed) {
        startMonitorService(refresh = true)
        checkExistingWifiPortalOnStartup()
    }
}

private fun handleWifiAvailable(network: Network) {
    val cm = connectivityManager ?: return
    val caps = cm.getNetworkCapabilities(network)
    if (caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true &&
        !caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
    ) {
        handler.post {
            val newFp = PortalNetworkHelper.getWifiSessionFingerprint(this, cm, network)
            val isNewNetwork = (preservedWifiNetwork != null && preservedWifiNetwork != network) ||
                (!newFp.isNullOrBlank() && !activeWifiFingerprint.isNullOrBlank() && newFp != activeWifiFingerprint)
            if (isNewNetwork) {
                resetForNewWifiSession(cm, network, newFp)
            } else {
                preservedWifiNetwork = network
                if (portalNetwork == null) {
                    portalNetwork = network
                }
                if (!newFp.isNullOrBlank()) {
                    activeWifiFingerprint = newFp
                }
            }
            lastWifiCapabilities = caps
            updateRouterInfo(caps)
        }
    }
}

private fun handleWifiCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
    if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
        !capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
    ) {
        handler.post {
            val cm = connectivityManager
            val newFp = cm?.let { PortalNetworkHelper.getWifiSessionFingerprint(this, it, network) }
            if (!newFp.isNullOrBlank() && !activeWifiFingerprint.isNullOrBlank() && newFp != activeWifiFingerprint) {
                resetForNewWifiSession(cm, network, newFp)
            } else {
                preservedWifiNetwork = network
                if (portalNetwork == null) {
                    portalNetwork = network
                }
                if (!newFp.isNullOrBlank()) {
                    activeWifiFingerprint = newFp
                }
            }
            lastWifiCapabilities = capabilities
            updateRouterInfo(capabilities)
        }
    }
}

private fun handleWifiLost(network: Network) {
    handler.post {
        lastWifiCapabilities = null
        val cm = connectivityManager ?: return@post
        val replacement = PortalNetworkHelper.findWifiNetwork(cm)
        if (replacement != null) {
            val repFp = PortalNetworkHelper.getWifiSessionFingerprint(this, cm, replacement)
            if (preservedWifiNetwork != replacement ||
                (!repFp.isNullOrBlank() && repFp != activeWifiFingerprint)
            ) {
                resetForNewWifiSession(cm, replacement, repFp)
            } else {
                preservedWifiNetwork = replacement
                if (portalNetwork == network) {
                    portalNetwork = replacement
                }
            }
        } else {
            resetForNewWifiSession(cm, null, null)
        }
        updateRouterInfo()
    }
}

private val wifiNetworkCallback: ConnectivityManager.NetworkCallback =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        object : ConnectivityManager.NetworkCallback(FLAG_INCLUDE_LOCATION_INFO) {
            override fun onAvailable(network: Network) = handleWifiAvailable(network)
            override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) =
                handleWifiCapabilitiesChanged(network, capabilities)
            override fun onLinkPropertiesChanged(network: Network, linkProperties: android.net.LinkProperties) {
                handler.post { updateRouterInfo() }
            }
            override fun onLost(network: Network) = handleWifiLost(network)
        }
    } else {
        object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) = handleWifiAvailable(network)
            override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) =
                handleWifiCapabilitiesChanged(network, capabilities)
            override fun onLinkPropertiesChanged(network: Network, linkProperties: android.net.LinkProperties) {
                handler.post { updateRouterInfo() }
            }
            override fun onLost(network: Network) = handleWifiLost(network)
        }
    }

private val vpnNetworkCallback =
    object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            handler.post {
                val connected = isVpnConnected()
                syncTerminalVpnState(connected)
                refreshNetworkTelemetry(emitOnChange = true)
                if (connected) {
                    onVpnStateChanged(true)
                }
            }
        }

        override fun onCapabilitiesChanged(
            network: Network,
            capabilities: NetworkCapabilities
        ) {
            if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
                handler.post {
                    syncTerminalVpnState(true)
                    refreshNetworkTelemetry(emitOnChange = true)
                    onVpnStateChanged(true)
                }
            }
        }

        override fun onLost(network: Network) {
            handler.post {
                val connected = isVpnConnected()
                syncTerminalVpnState(connected)
                refreshNetworkTelemetry(emitOnChange = true)
                onVpnStateChanged(connected)
            }
        }
    }

private val licenseNetworkCallback =
    object : ConnectivityManager.NetworkCallback() {

        override fun onAvailable(network: Network) {
            handler.post {
                refreshNetworkTelemetry(emitOnChange = true)
                updateInternetStatus()
                verifyLicenseWhenOnline()
                refreshIpLocationIfNeeded()
            }
        }

        override fun onCapabilitiesChanged(
            network: Network,
            capabilities: NetworkCapabilities
        ) {
            val validated = capabilities.hasCapability(
                NetworkCapabilities.NET_CAPABILITY_VALIDATED
            )

            handler.post {
                refreshNetworkTelemetry(emitOnChange = true)
                updateInternetStatus()

                if (validated) {
                    verifyLicenseWhenOnline()
                    refreshIpLocationIfNeeded()
                }
            }
        }

        override fun onLost(network: Network) {
            handler.post {
                lastLicenseNetworkState = false
                refreshNetworkTelemetry(emitOnChange = true)
                updateInternetStatus()
                refreshIpLocationIfNeeded(force = true)
            }
        }
    }

private val updater = object : Runnable {
    override fun run() {
        if (!appInitialized || isFinishing || isDestroyed) return

        if (stage == Stage.WAIT_VPN &&
            !logoutFallbackTriggered &&
            !normalVpnLogoutStarted &&
            hasVpnFallbackDeadlineExpired()
        ) {
            checkAndTriggerVpnFallbackTimeout()
        }

        updateRouterInfo()
        updateDeviceDataUsage()
        updateActivationStatus()
        updateClock()

        handler.postDelayed(this, 1000)
    }
}  

private val timerUpdater = object : Runnable {  
    override fun run() {  
        if (!secondLoginTimerRunning) return  

        secondLoginElapsedSeconds =  
            (SystemClock.elapsedRealtime() -  
                secondLoginTimerStartedAt) / 1000L  

        if (::secondLoginTimerStatus.isInitialized) {  
            secondLoginTimerStatus.text =  
                "SECOND LOGIN SEARCH: ${secondLoginElapsedSeconds}s"  
        }  

        handler.postDelayed(this, 1000)  
    }  
}  

private val globeUpdater = object : Runnable {  
    override fun run() {  
        if (::globeView.isInitialized) globeView.invalidate()  
        if (::cyberRadarView.isInitialized) cyberRadarView.invalidate()
        if (::hackingTerminalView.isInitialized) hackingTerminalView.invalidate()
        handler.postDelayed(this, 40)  
    }  
}  

override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    window.statusBarColor = dark
    window.navigationBarColor = dark

    if (savedInstanceState != null) {
        restoreWorkflowInstanceState(savedInstanceState)
    }

    window.decorView.post {
        if (isFinishing || isDestroyed) return@post
        // Initialize immediately without blocking startup behind remote update checks
        ActivationManager.requireActivation(this) {
            initializeApplication()
        }
        checkForForcedUpdate(backgroundOnly = true)
    }
}

private fun restoreWorkflowInstanceState(savedInstanceState: Bundle) {
    pendingWebViewState = savedInstanceState.getBundle("webview_state")
    val restoredSessionId = savedInstanceState.getLong("workflow_session_id", 0L)
    if (restoredSessionId > 0L) {
        workflowSessionId = restoredSessionId
    }
    stage = try {
        Stage.valueOf(savedInstanceState.getString("stage", Stage.IDLE.name) ?: Stage.IDLE.name)
    } catch (_: Exception) {
        Stage.IDLE
    }
    portalUrl = savedInstanceState.getString("portal_url", "") ?: ""
    activeSessionUrl = savedInstanceState.getString("active_session_url", null)
    activeDetectionType = savedInstanceState.getString("active_detection_type", null)
    completedSessionUrl = savedInstanceState.getString("completed_session_url", null)
    autoLaunchConsumedForWifiSession = savedInstanceState.getBoolean("auto_launch_consumed", false)
    vpnOpened = savedInstanceState.getBoolean("vpn_opened", false)
    vpnOpenedAtMs = savedInstanceState.getLong("vpn_opened_at_ms", 0L)
    vpnFallbackDeadlineElapsedMs = savedInstanceState.getLong("vpn_fallback_deadline_elapsed", 0L)
    logoutFallbackTriggered = savedInstanceState.getBoolean("logout_fallback_triggered", false)
    normalVpnLogoutStarted = savedInstanceState.getBoolean("normal_vpn_logout_started", false)
    awaitingLogoutPageReload = savedInstanceState.getBoolean("awaiting_logout_page_reload", false)
    logoutSearchStartedAt = savedInstanceState.getLong("logout_search_started_at", 0L)
    loginSubmitted = savedInstanceState.getBoolean("login_submitted", false)
    vpnConnectedConfirmed = savedInstanceState.getBoolean("vpn_connected_confirmed", false)
    secondLoginButtonFound = savedInstanceState.getBoolean("second_login_button_found", false)
    stepNotificationUrlDetected = savedInstanceState.getBoolean("step_notif_url", false)
    stepOriginalPortalOpened = savedInstanceState.getBoolean("step_portal_opened", false)
    stepLoginCompleted = savedInstanceState.getBoolean("step_login_done", false)
    stepLogoutControlDetected = savedInstanceState.getBoolean("step_logout_detected", false)
    stepVpnConnectedConfirmed = savedInstanceState.getBoolean("step_vpn_confirmed", false)
    stepReturnedFromVpnToWebView = savedInstanceState.getBoolean("step_returned_from_vpn", false)
    stepLogoutVerified = savedInstanceState.getBoolean("step_logout_verified", false)
    stepSecondSignInCompleted = savedInstanceState.getBoolean("step_second_signin", false)
    googlePageLoadedInWebView = savedInstanceState.getBoolean("step_google_loaded", false)
    realInternetProbeVerified = savedInstanceState.getBoolean("step_real_net", false)
    netWorkingVerified = savedInstanceState.getBoolean("net_working_verified", false)
    if (vpnFallbackDeadlineElapsedMs > 0L && !stepLogoutVerified) {
        VpnAutomationBridge.restoreFallbackWindow(
            sessionId = workflowSessionId,
            deadlineElapsedMs = vpnFallbackDeadlineElapsedMs,
            fallbackTriggered = logoutFallbackTriggered,
            normalVpnStarted = normalVpnLogoutStarted
        )
    }
}

override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    outState.putLong("workflow_session_id", workflowSessionId)
    outState.putString("stage", stage.name)
    outState.putString("portal_url", portalUrl)
    outState.putString("active_session_url", activeSessionUrl)
    outState.putString("active_detection_type", activeDetectionType)
    outState.putString("completed_session_url", completedSessionUrl)
    outState.putBoolean("auto_launch_consumed", autoLaunchConsumedForWifiSession)
    outState.putBoolean("vpn_opened", vpnOpened)
    outState.putLong("vpn_opened_at_ms", vpnOpenedAtMs)
    outState.putLong("vpn_fallback_deadline_elapsed", vpnFallbackDeadlineElapsedMs)
    outState.putBoolean("logout_fallback_triggered", logoutFallbackTriggered)
    outState.putBoolean("normal_vpn_logout_started", normalVpnLogoutStarted)
    outState.putBoolean("awaiting_logout_page_reload", awaitingLogoutPageReload)
    outState.putLong("logout_search_started_at", logoutSearchStartedAt)
    outState.putBoolean("login_submitted", loginSubmitted)
    outState.putBoolean("vpn_connected_confirmed", vpnConnectedConfirmed)
    outState.putBoolean("second_login_button_found", secondLoginButtonFound)
    outState.putBoolean("step_notif_url", stepNotificationUrlDetected)
    outState.putBoolean("step_portal_opened", stepOriginalPortalOpened)
    outState.putBoolean("step_login_done", stepLoginCompleted)
    outState.putBoolean("step_logout_detected", stepLogoutControlDetected)
    outState.putBoolean("step_vpn_confirmed", stepVpnConnectedConfirmed)
    outState.putBoolean("step_returned_from_vpn", stepReturnedFromVpnToWebView)
    outState.putBoolean("step_logout_verified", stepLogoutVerified)
    outState.putBoolean("step_second_signin", stepSecondSignInCompleted)
    outState.putBoolean("step_google_loaded", googlePageLoadedInWebView)
    outState.putBoolean("step_real_net", realInternetProbeVerified)
    outState.putBoolean("net_working_verified", netWorkingVerified)
    if (::webView.isInitialized) {
        val wvBundle = Bundle()
        webView.saveState(wvBundle)
        outState.putBundle("webview_state", wvBundle)
    }
}

private fun checkForForcedUpdate(backgroundOnly: Boolean = false) {
    metadataExecutor.execute {
        var connection: HttpURLConnection? = null

        try {
            val versionCode = if (Build.VERSION.SDK_INT >= 28) {
                packageManager.getPackageInfo(packageName, 0).longVersionCode
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, 0).versionCode.toLong()
            }

            val url = URL("$UPDATE_API?versionCode=$versionCode")
            connection = url.openConnection() as HttpURLConnection
            connection.requestMethod = "GET"
            connection.connectTimeout = if (backgroundOnly) 5000 else 10000
            connection.readTimeout = if (backgroundOnly) 5000 else 10000

            val response = connection.inputStream.bufferedReader().use {
                it.readText()
            }

            val json = JSONObject(response)

            val updateAvailable = json.optBoolean("updateAvailable", false)
            val forceUpdate = json.optBoolean("forceUpdate", false)

            val versionName = json.optString("versionName", "")
            val message = json.optString("message", "A new version is available.")
            val downloadUrl = json.optString("downloadUrl", "")

            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread

                if (updateAvailable && forceUpdate) {
                    showForceUpdateDialog(versionName, message, downloadUrl)
                } else if (!backgroundOnly) {
                    ActivationManager.requireActivation(this) {
                        initializeApplication()
                    }
                }
            }

        } catch (e: Exception) {
            // সার্ভারে যোগাযোগ না হলে পুরোনো অ্যাপের স্বাভাবিক কাজ চালু থাকবে।
            if (!backgroundOnly) {
                runOnUiThread {
                    if (!isFinishing && !isDestroyed) {
                        ActivationManager.requireActivation(this) {
                            initializeApplication()
                        }
                    }
                }
            }
        } finally {
            connection?.disconnect()
        }
    }
}

private fun showForceUpdateDialog(
    versionName: String,
    message: String,
    downloadUrl: String
) {
    val validUrl = downloadUrl.startsWith("https://")

    val updateMessage = buildString {
        append("A new version is required.\n\n")
        if (versionName.isNotBlank()) {
            append("Version: $versionName\n\n")
        }
        append(message)
    }

    val dialog = AlertDialog.Builder(this)
        .setTitle("UPDATE REQUIRED")
        .setMessage(updateMessage)
        .setCancelable(false)
        .setPositiveButton("UPDATE NOW", null)
        .create()

    dialog.setCanceledOnTouchOutside(false)

    dialog.setOnShowListener {
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            if (validUrl) {
                try {
                    val intent = Intent(
                        Intent.ACTION_VIEW,
                        Uri.parse(downloadUrl)
                    )
                    startActivity(intent)
                } catch (e: Exception) {
                    Toast.makeText(
                        this,
                        "Unable to open update link",
                        Toast.LENGTH_LONG
                    ).show()
                }
            } else {
                Toast.makeText(
                    this,
                    "Update download link is invalid",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    dialog.show()
}

private fun initializeApplication() {  
    if (appInitialized || isFinishing) return  

    if (!ActivationManager.hasAccess(this)) {  
        ActivationManager.requireActivation(this) {  
            initializeApplication()  
        }  
        return  
    }  

    appInitialized = true  

    dataBaselineRx = TrafficStats.getTotalRxBytes()  
    dataBaselineTx = TrafficStats.getTotalTxBytes()  
    lastRx = dataBaselineRx  
    lastTx = dataBaselineTx  

    dataUsageSupported =  
        dataBaselineRx != TrafficStats.UNSUPPORTED.toLong() &&  
        dataBaselineTx != TrafficStats.UNSUPPORTED.toLong()  

    createScreen()

    pendingWebViewState?.let { savedWv ->
        webView.restoreState(savedWv)
        pendingWebViewState = null
    }

    registerLicenseNetworkCallback()
    registerWifiPortalReceiver()
    registerVpnFallbackTimeoutReceiver()
    registerWifiStateReceiver()
    registerSystemBatteryReceiver()
    restorePersistedLogoutControl()
    restorePersistedVpnFallbackStateIfNeeded()

    handler.post(updater)
    handler.post(globeUpdater)

    requestStartupPermissions()
    startMonitorService()
    requestWifiNotificationAccess()

    TerminalMonitorBus.visitedDomainEvent.observe(this) { entry ->
        if (entry != null) {
            val (domain, source) = entry
            terminalFeed.lastVisitedDomain = domain
            terminalFeed.lastDomainSource = source
            pushTerminalEvent("BROWSER: $domain [$source]", green)
        }
    }
    TerminalMonitorBus.foregroundAppEvent.observe(this) { appLabel ->
        if (!appLabel.isNullOrBlank()) {
            terminalFeed.appActivityStatus = "APP: $appLabel"
            pushTerminalEvent("APP ACTIVE: $appLabel", cyan)
        }
    }

    NetworkStatusManager.captivePortalDetected.observe(this) { detected ->
        updateWebViewStatusDisplay()
        updateRouterInfo()
        if (detected && stage == Stage.IDLE) {
            val url = NetworkStatusManager.detectedPortalUrl.value
            val detType = NetworkStatusManager.latestDetectionType.value
            handleDetectedPortalLaunch(
                detectedUrl = url,
                detectionType = detType,
                detectedAt = System.currentTimeMillis(),
                forceIfIdleOrFinished = false
            )
        }
    }
    NetworkStatusManager.portalLoginDetected.observe(this) { detected ->
        updateWebViewStatusDisplay()
        if (detected && stage == Stage.IDLE) {
            handleDetectedPortalLaunch(
                detectedUrl = NetworkStatusManager.detectedPortalUrl.value,
                detectionType = WifiNotificationListener.TYPE_PORTAL_LOGIN,
                detectedAt = System.currentTimeMillis(),
                forceIfIdleOrFinished = false
            )
        }
    }
    NetworkStatusManager.viewWebsiteDetected.observe(this) { detected ->
        updateWebViewStatusDisplay()
        if (detected && stage == Stage.IDLE) {
            handleDetectedPortalLaunch(
                detectedUrl = NetworkStatusManager.detectedPortalUrl.value,
                detectionType = WifiNotificationListener.TYPE_VIEW_WEBSITE,
                detectedAt = System.currentTimeMillis(),
                forceIfIdleOrFinished = false
            )
        }
    }
    NetworkStatusManager.detectedPortalUrl.observe(this) {
        updateWebViewStatusDisplay()
    }
    NetworkStatusManager.vpnConnected.observe(this) { vpnActive ->
        updateWebViewStatusDisplay()
        syncTerminalVpnState(vpnActive || isVpnConnected())
        if (vpnActive) {
            updateInternetStatus()
        }
    }

    val handledIncoming = handleIncomingLaunchIntent(intent)
    if (!handledIncoming && stage == Stage.IDLE) {
        checkExistingWifiPortalOnStartup()
    } else if (stage == Stage.WAIT_VPN && vpnFallbackDeadlineElapsedMs > 0L && !logoutFallbackTriggered) {
        scheduleVpnFallbackTimeoutCheck()
    }

    refreshSystemMetrics(null)
    refreshNetworkTelemetry(emitOnChange = true)
    syncTerminalVpnState(isVpnConnected(), isInitialSeed = true)
    syncTerminalLicenseMetrics(emitEvent = true)
    terminalFeed.extMonitorPermissionGranted = isVpnAutoConnectEnabled()
    if (!terminalFeed.extMonitorPermissionGranted && !extBrowserNoticeLogged) {
        extBrowserNoticeLogged = true
        pushTerminalEvent("EXT BROWSER: PERMISSION REQ", cyan)
    }

    updateRouterInfo()
    updateIpDetails()
    updateInternetStatus()
    updateActivationStatus()
    updateDeviceDataUsage()
    updateClock()
    updateWebViewStatusDisplay()

    verifyLicenseWhenOnline()
    checkForFlashPopup()
}

private fun checkForFlashPopup() {
    if (flashPopupChecked || isFinishing || isDestroyed) return
    flashPopupChecked = true

    metadataExecutor.execute {
        var connection: HttpURLConnection? = null
        try {
            val url = URL(FLASH_API)
            connection = url.openConnection() as HttpURLConnection
            connection.requestMethod = "GET"
            connection.connectTimeout = 9000
            connection.readTimeout = 9000

            val response = connection.inputStream.bufferedReader().use {
                it.readText()
            }

            val json = JSONObject(response)
            val active = json.optBoolean("active", false)
            val title = json.optString("title", "").trim()
            val message = json.optString("message", "").trim()
            val hasFile = json.optBoolean("hasFile", false)
            val fileUrl = json.optString("fileUrl", "").trim()
            val fileName = json.optString("fileName", "").trim()

            if (active && (title.isNotBlank() || message.isNotBlank())) {
                runOnUiThread {
                    if (!isFinishing && !isDestroyed) {
                        showFlashPopupDialog(
                            title = title,
                            message = message,
                            hasFile = hasFile && fileUrl.startsWith("https://"),
                            fileUrl = fileUrl,
                            fileName = fileName
                        )
                    }
                }
            }
        } catch (_: Exception) {
            // Optional flash popup failure does not block app usage.
        } finally {
            connection?.disconnect()
        }
    }
}

private fun showFlashPopupDialog(
    title: String,
    message: String,
    hasFile: Boolean,
    fileUrl: String,
    fileName: String
) {
    if (flashDialog?.isShowing == true || isFinishing || isDestroyed) return

    val density = resources.displayMetrics.density
    fun dp(v: Int) = (v * density).toInt()

    val box = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(20), dp(18), dp(20), dp(14))
        background = GradientDrawable().apply {
            setColor(Color.rgb(5, 17, 35))
            cornerRadius = dp(16).toFloat()
            setStroke(2, cyan)
        }
    }

    val heading = TextView(this).apply {
        text = title.ifBlank { "FLASH NOTICE" }
        textSize = 17f
        gravity = Gravity.CENTER
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(cyan)
        setPadding(0, 0, 0, dp(10))
    }
    box.addView(heading)

    if (message.isNotBlank()) {
        val msgView = TextView(this).apply {
            text = message
            textSize = 13f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            setLineSpacing(4f, 1.1f)
            setPadding(0, 0, 0, dp(14))
        }
        val scroll = ScrollView(this).apply {
            addView(msgView)
        }
        box.addView(
            scroll,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )
    }

    val dialog = AlertDialog.Builder(this)
        .setView(box)
        .create()

    if (hasFile && fileUrl.startsWith("https://")) {
        val label = if (fileName.isNotBlank()) {
            "DOWNLOAD $fileName"
        } else {
            "DOWNLOAD FILE"
        }

        val downloadBtn = makeButton(label) {
            try {
                startActivity(
                    Intent(Intent.ACTION_VIEW, Uri.parse(fileUrl))
                )
            } catch (_: Exception) {
                toast("Unable to open download link")
            }
        }.apply {
            background = rounded(Color.rgb(0, 90, 115), green)
        }
        box.addView(downloadBtn)
    }

    val closeBtn = makeButton("CLOSE") {
        dialog.dismiss()
    }
    box.addView(closeBtn)

    dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
    flashDialog = dialog
    dialog.show()
}

private fun registerLicenseNetworkCallback() {
    val cm = connectivityManager ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).also {
        connectivityManager = it
    }

    if (!networkCallbackRegistered) {
        try {
            val request = NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build()
            cm.registerNetworkCallback(request, licenseNetworkCallback)
            networkCallbackRegistered = true
        } catch (_: Exception) {
            networkCallbackRegistered = false
        }
    }

    if (!wifiCallbackRegistered) {
        try {
            val wifiRequest = NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .build()
            cm.registerNetworkCallback(wifiRequest, wifiNetworkCallback)
            wifiCallbackRegistered = true
            preservedWifiNetwork = PortalNetworkHelper.findWifiNetwork(cm)
        } catch (_: Exception) {
            wifiCallbackRegistered = false
        }
    }

    if (!vpnCallbackRegistered) {
        try {
            val vpnRequest = NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_VPN)
                .removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
                .build()
            cm.registerNetworkCallback(vpnRequest, vpnNetworkCallback)
            vpnCallbackRegistered = true
            vpnConnectedConfirmed = PortalNetworkHelper.isVpnConnected(cm)
        } catch (_: Exception) {
            vpnCallbackRegistered = false
        }
    }
}  

private fun verifyLicenseWhenOnline() {  
    if (!appInitialized || isFinishing || isDestroyed) return  

    val online = hasValidatedInternet()  

    if (!online) {  
        lastLicenseNetworkState = false  
        return  
    }  

    if (lastLicenseNetworkState) return  

    lastLicenseNetworkState = true  

    ActivationManager.verifySavedLicense(this) { result ->
        runOnUiThread {
            updateActivationStatus()
            syncTerminalLicenseMetrics(emitEvent = false)

            when (result) {
                "INVALID", "REVOKED", "EXPIRED", "DEVICE_LIMIT", "DEVICE_CONFLICT" -> {
                    Log.w(TAG, "Online license verification returned: $result")
                    pushTerminalEvent("SERVER LIC: $result", red)
                    if (result == "DEVICE_LIMIT" || result == "DEVICE_CONFLICT") {
                        pushTerminalEvent("DEV VALIDATION: $result", red)
                    }
                }

                "VALID" -> {
                    Log.i(TAG, "Activation key verified online")
                    pushTerminalEvent("SERVER LIC: VALID", green)
                    pushTerminalEvent("DEV VALIDATION: VALID", green)
                }

                "NO_LICENSE" -> {
                    pushTerminalEvent("SERVER LIC: NO LICENSE", red)
                }

                else -> {
                    pushTerminalEvent("SERVER LIC: OFFLINE/ERR", cyan)
                }
            }
        }
    }
}

private fun createScreen() {
    val density = resources.displayMetrics.density
    fun dp(v: Float): Int = (v * density).toInt().coerceAtLeast(1)
    val screenHeightDp = (resources.displayMetrics.heightPixels / density.coerceAtLeast(1f))
    val radarHeightDp = when {
        screenHeightDp < 700f -> 66f
        screenHeightDp < 800f -> 80f
        else -> 98f
    }
    val terminalHeightDp = when {
        screenHeightDp < 700f -> 52f
        screenHeightDp < 800f -> 62f
        else -> 76f
    }
    val globeHeightDp = when {
        screenHeightDp < 700f -> 92f
        screenHeightDp < 800f -> 108f
        else -> 126f
    }

    root = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(10f), dp(4f), dp(10f), dp(4f))
        background = GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(
                Color.rgb(3, 8, 22),
                Color.rgb(5, 20, 38),
                Color.rgb(2, 8, 20)
            )
        )
    }

    val scroll = ScrollView(this).apply {
        isFillViewport = true
        background = GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(
                Color.rgb(3, 8, 22),
                Color.rgb(5, 20, 38),
                Color.rgb(2, 8, 20)
            )
        )
    }

    val content = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
    }

    scroll.addView(content)

    val title = TextView(this).apply {
        text = "⚡ ULTRA LOADER ⚡"
        textSize = 18.5f
        gravity = Gravity.CENTER
        typeface = Typeface.DEFAULT_BOLD
        letterSpacing = 0.08f
        setTextColor(cyan)
        setShadowLayer(10f, 0f, 0f, Color.argb(165, 0, 225, 255))
        setPadding(dp(4f), dp(2f), dp(4f), 0)
    }

    val subtitle = TextView(this).apply {
        text = "QUANTUM TUNNEL MATRIX  •  CYBER CONTROL"
        textSize = 8.5f
        gravity = Gravity.CENTER
        letterSpacing = 0.10f
        setTextColor(Color.rgb(160, 215, 235))
        setPadding(dp(4f), 0, dp(4f), dp(4f))
    }

    status = TextView(this).apply {
        tag = "workflow_status_text"
        text = "● PLEASE WAIT TO CONNECT"
        textSize = 11f
        gravity = Gravity.CENTER
        typeface = Typeface.DEFAULT_BOLD
        letterSpacing = 0.05f
        setTextColor(cyan)
        setPadding(dp(14f), dp(5f), dp(14f), dp(5f))
        background = GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            intArrayOf(
                Color.rgb(6, 26, 48),
                Color.rgb(9, 36, 62),
                Color.rgb(6, 26, 48)
            )
        ).apply {
            cornerRadius = 30f * density
            setStroke((1.5f * density).toInt().coerceAtLeast(1), cyan)
        }
    }

    val dashboardColumns = LinearLayout(this).apply {  
        orientation = LinearLayout.HORIZONTAL  
        gravity = Gravity.TOP  
    }  

    val leftColumn = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
    }

    val rightColumn = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
    }

    val ipPanel = createPanel()  
    ipPanel.addView(panelHeading("🌐 IP DETAILS"))  

    ipDetails = panelText(  
        "PUBLIC IP: CHECKING...\nCOUNTRY: --\nCITY: --\nISP: --\nVPN: CHECKING..."  
    )  
    ipPanel.addView(ipDetails)  

    val dataPanel = createPanel()  
    dataPanel.addView(panelHeading("📊 DATA USAGE • LIVE STREAM"))  

    dataDetails = panelText(  
        "DL: --  •  UL: --\nTOT: --  •  SPD: --"  
    )  
    dataPanel.addView(dataDetails)

    hackingTerminalView = HackingTerminalView(this).apply {
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(terminalHeightDp)
        ).apply {
            setMargins(0, dp(3f), 0, dp(1f))
        }
    }
    dataPanel.addView(hackingTerminalView)  

    val radarPanel = createPanel()
    radarPanel.addView(panelHeading("🛰 NETWORK PULSE"))

    val radarHeightPx = dp(radarHeightDp)
    cyberRadarView = CyberRadarView(this).apply {
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            radarHeightPx
        )
    }
    radarPanel.addView(cyberRadarView)

    radarStatusText = panelText("RADAR: SCANNING\nSIGNAL: ACTIVE")
    radarPanel.addView(radarStatusText)

    val activationPanel = createPanel()
    activationPanel.addView(panelHeading("🔐 ACTIVATION KEY"))

    licenseDetails = panelText(
        "ULTRA ACTIVATION\nCHECKING LICENSE..."
    )
    activationPanel.addView(licenseDetails)

    val buyButton = makeButton("BUY NEW ACTIVATION KEY") {
        openPackagePurchase()
    }.apply {
        textSize = 9.5f
        minHeight = dp(32f)
        minimumHeight = dp(32f)
        setPadding(dp(6f), dp(4f), dp(6f), dp(4f))
        layoutParams = matchWrap().apply {
            setMargins(0, dp(3f), 0, 0)
        }
    }
    activationPanel.addView(buyButton)

    val joinWhatsAppButton = makeButton("JOIN WHATSAPP GROUP") {
        openWhatsAppGroup()
    }.apply {
        contentDescription = "Join WhatsApp Group"
        textSize = 9.5f
        background = rounded(Color.rgb(18, 140, 126), Color.rgb(37, 211, 102))
        setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.ic_whatsapp, 0, 0, 0)
        compoundDrawablePadding = dp(5f)
        minHeight = dp(48f)
        minimumHeight = dp(48f)
        setPadding(dp(8f), dp(4f), dp(8f), dp(4f))
        layoutParams = matchWrap().apply {
            setMargins(0, dp(4f), 0, 0)
        }
    }
    activationPanel.addView(joinWhatsAppButton)

    val globePanel = createPanel()
    globePanel.addView(panelHeading("🌍 LIVE GLOBE"))

    val globeSizePx = dp(globeHeightDp)
    globeView = GlobeView(this).apply {
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            globeSizePx
        )
    }

    globePanel.addView(globeView)

    globeLocationDetails = panelText(
        "📍 LOCATION: CHECKING...\nIP: --"
    )
    globePanel.addView(globeLocationDetails)

    leftColumn.addView(
        ipPanel,
        matchWrap().apply {
            setMargins(0, 0, 0, dp(4f))
        }
    )
    leftColumn.addView(
        dataPanel,
        matchWrap().apply {
            setMargins(0, 0, 0, dp(4f))
        }
    )
    leftColumn.addView(
        radarPanel,
        matchWrap()
    )

    rightColumn.addView(
        activationPanel,
        matchWrap().apply {
            setMargins(0, 0, 0, dp(4f))
        }
    )
    rightColumn.addView(
        globePanel,
        matchWrap()
    )

    dashboardColumns.addView(
        leftColumn,
        LinearLayout.LayoutParams(0, -2, 1f).apply {
            setMargins(dp(2f), dp(2f), dp(4f), dp(2f))
        }
    )

    dashboardColumns.addView(
        rightColumn,
        LinearLayout.LayoutParams(0, -2, 1f).apply {
            setMargins(dp(4f), dp(2f), dp(2f), dp(2f))
        }
    )

    val loginPanel = createPanel().apply {
        tag = "saved_login_panel"
        setPadding(dp(8f), dp(5f), dp(8f), dp(6f))
    }
    loginPanel.addView(panelHeading("🔑 SAVED LOGIN DETAILS").apply {
        setPadding(dp(2f), 0, dp(2f), dp(3f))
    })

    userInput = makeEditText("Portal User ID", false).apply {
        minHeight = dp(34f)
        minimumHeight = dp(34f)
    }
    passwordInput = makeEditText("Portal Password", true).apply {
        minHeight = dp(34f)
        minimumHeight = dp(34f)
    }

    val inputsColumn = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        addView(userInput)
        addView(passwordInput)
    }

    saveLoginButton = makeButton("SAVE LOGIN DETAILS") {
        val user = userInput.text.toString().trim()
        val pass = passwordInput.text.toString()

        if (user.isBlank() || pass.isBlank()) {
            toast("Please enter User ID and Password")
        } else if (saveCredentials(user, pass)) {
            toast("Login details encrypted and saved")
            Log.i(TAG, "Portal credentials saved cleanly")
        } else {
            toast("Save failed")
            Log.e(TAG, "Failed to encrypt/save portal credentials")
        }
    }.apply {
        tag = "save_login_button"
        textSize = 10f
        minHeight = dp(34f)
        minimumHeight = dp(34f)
        gravity = Gravity.CENTER
        setSingleLine(true)
        setPadding(dp(6f), dp(4f), dp(6f), dp(4f))
        background = GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            intArrayOf(
                Color.rgb(8, 58, 86),
                Color.rgb(12, 78, 108)
            )
        ).apply {
            cornerRadius = 12f * density
            setStroke((1.2f * density).toInt().coerceAtLeast(1), cyan)
        }
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(34f)
        ).apply {
            setMargins(0, dp(2f), 0, dp(2f))
        }
    }

    defaultAppButton = makeButton("⚙ DEFAULT BROWSER") {
        openDefaultBrowserSettings()
    }.apply {
        tag = "default_browser_button"
        textSize = 10f
        minHeight = dp(34f)
        minimumHeight = dp(34f)
        gravity = Gravity.CENTER
        setSingleLine(true)
        setPadding(dp(6f), dp(4f), dp(6f), dp(4f))
        background = GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            intArrayOf(
                Color.rgb(10, 42, 68),
                Color.rgb(16, 62, 88)
            )
        ).apply {
            cornerRadius = 12f * density
            setStroke((1.2f * density).toInt().coerceAtLeast(1), Color.argb(180, 0, 225, 255))
        }
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(34f)
        ).apply {
            setMargins(0, dp(2f), 0, dp(2f))
        }
    }

    val rightActionsColumn = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_VERTICAL
        addView(saveLoginButton)
        addView(defaultAppButton)
    }

    val credentialsRow = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        addView(
            inputsColumn,
            LinearLayout.LayoutParams(
                0,
                LinearLayout.LayoutParams.WRAP_CONTENT,
                1f
            ).apply {
                setMargins(0, 0, dp(5f), 0)
            }
        )
        addView(
            rightActionsColumn,
            LinearLayout.LayoutParams(
                0,
                LinearLayout.LayoutParams.WRAP_CONTENT,
                1f
            ).apply {
                setMargins(dp(5f), 0, 0, 0)
            }
        )
    }
    loginPanel.addView(
        credentialsRow,
        matchWrap().apply {
            setMargins(0, 0, 0, dp(4f))
        }
    )

    val startBtnHeight = dp(46f)
    startLoaderButton = makeButton("▶ START ULTRA LOADER") {
        if (!checkActivationBeforeAction()) return@makeButton
        startPortalProcess(userInitiated = true)
    }.apply {
        tag = "start_loader_button"
        textSize = 14.5f
        letterSpacing = 0.05f
        minHeight = startBtnHeight
        minimumHeight = startBtnHeight
        setPadding(dp(8f), dp(6f), dp(8f), dp(6f))
        background = GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            intArrayOf(
                Color.rgb(0, 88, 128),
                Color.rgb(0, 126, 134),
                Color.rgb(0, 148, 108)
            )
        ).apply {
            cornerRadius = 15f * density
            setStroke((1.5f * density).toInt().coerceAtLeast(2), Color.rgb(0, 240, 200))
        }
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            startBtnHeight
        ).apply {
            setMargins(0, dp(2f), 0, dp(2f))
        }
    }
    loginPanel.addView(startLoaderButton)

    notifAccessButton = makeButton("⚠ ENABLE WIFI NOTIFICATION ACCESS") {
        try {
            startActivity(
                Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS")
            )
        } catch (_: Exception) {
            toast("Unable to open Notification Access settings")
        }
    }.apply {
        textSize = 10.5f
        minHeight = dp(36f)
        minimumHeight = dp(36f)
        setPadding(dp(6f), dp(4f), dp(6f), dp(4f))
        background = rounded(Color.rgb(120, 35, 35), red)
        visibility = if (isNotificationAccessEnabled()) View.GONE else View.VISIBLE
    }
    loginPanel.addView(notifAccessButton)

    vpnAutoAccessButton = makeButton("⚡ ENABLE AUTO VPN CONNECT (ACCESSIBILITY)") {
        openVpnAutoConnectSettings()
    }.apply {
        textSize = 10.5f
        minHeight = dp(36f)
        minimumHeight = dp(36f)
        setPadding(dp(6f), dp(4f), dp(6f), dp(4f))
        background = rounded(Color.rgb(0, 72, 102), cyan)
        visibility = if (isVpnAutoConnectEnabled()) View.GONE else View.VISIBLE
    }
    loginPanel.addView(vpnAutoAccessButton)

    webTitle = TextView(this).apply {
        text = "📈 LIVE INTERNET USAGE GRAPH"
        textSize = 11.5f
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(cyan)
        setPadding(dp(5f), dp(8f), dp(5f), dp(4f))
    }

    webView = WebView(this).apply {
        alpha = 0f
        visibility = View.VISIBLE
        isFocusable = false
        isFocusableInTouchMode = false
        isClickable = false
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS

        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.loadsImagesAutomatically = true
        settings.javaScriptCanOpenWindowsAutomatically = false
        settings.setSupportMultipleWindows(false)
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE

        settings.userAgentString = WebSettings.getDefaultUserAgent(this@MainActivity)
            .replace("; wv", "")

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)

        webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                webViewPageProgress = newProgress
            }
        }

        webViewClient = object : WebViewClient() {

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val targetUrl = request?.url?.toString().orEmpty()
                if (request?.isForMainFrame == true &&
                    targetUrl.isNotBlank() &&
                    !targetUrl.startsWith("http://", ignoreCase = true) &&
                    !targetUrl.startsWith("https://", ignoreCase = true)
                ) {
                    return true
                }
                if (
                    stage == Stage.CHECK_INTERNET &&
                    !netWorkingVerified &&
                    request?.isForMainFrame == true
                ) {
                    if (!isValidGoogleCheckUrl(targetUrl)) {
                        Log.d(TAG, "Blocked non-Google mainFrame redirect during CHECK_INTERNET: $targetUrl")
                        handler.removeCallbacks(netCheckPageTimeoutRunnable)
                        scheduleNextNetCheckRefresh(1500L)
                        return true
                    }
                }
                return super.shouldOverrideUrlLoading(view, request)
            }

            override fun onPageStarted(
                view: WebView?,
                url: String?,
                favicon: Bitmap?
            ) {
                netCheckPageHasError = false
                webViewPageProgress = 0
                Log.d(TAG, "WebView onPageStarted stage=$stage url=$url")
                val domain = TerminalSanitizer.extractCleanDomain(url)
                if (domain != null) {
                    TerminalMonitorBus.postVisitedDomain(domain, "WEBVIEW")
                }
                if (
                    stage == Stage.CHECK_INTERNET &&
                    !netWorkingVerified &&
                    !isValidGoogleCheckUrl(url)
                ) {
                    view?.stopLoading()
                    handler.removeCallbacks(netCheckPageTimeoutRunnable)
                    scheduleNextNetCheckRefresh(1500L)
                    return
                }
                if (stage == Stage.LOGIN && !loginSubmitted) {
                    handler.removeCallbacks(portalLoadWatchdogRunnable)
                    handler.postDelayed(portalLoadWatchdogRunnable, PORTAL_LOAD_WATCHDOG_MS)
                    pushTerminalEvent("PORTAL LOADING...", cyan, allowPortalWord = true)
                }
                if (!dashboardShown && stage != Stage.IDLE && !netWorkingVerified) {
                    workflowStatus("PORTAL PAGE LOADING...")
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    Log.w(TAG, "WebView mainFrame error stage=$stage code=${error?.errorCode} desc=${error?.description} url=${request.url}")
                    netCheckPageHasError = true
                    if (stage == Stage.CHECK_INTERNET && !googlePageLoadedInWebView && !netWorkingVerified) {
                        handler.removeCallbacks(netCheckPageTimeoutRunnable)
                        scheduleNextNetCheckRefresh(1000L)
                    } else if (stage == Stage.LOGOUT || stage == Stage.VERIFY_LOGOUT) {
                        scheduleLogoutRetryAfterNetworkError()
                    }
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                if (
                    request?.isForMainFrame == true &&
                    errorResponse != null &&
                    errorResponse.statusCode >= 400
                ) {
                    Log.w(TAG, "WebView HTTP error stage=$stage code=${errorResponse.statusCode} url=${request.url}")
                    netCheckPageHasError = true
                    if (stage == Stage.CHECK_INTERNET && !googlePageLoadedInWebView && !netWorkingVerified) {
                        handler.removeCallbacks(netCheckPageTimeoutRunnable)
                        scheduleNextNetCheckRefresh(1000L)
                    } else if (stage == Stage.LOGOUT || stage == Stage.VERIFY_LOGOUT) {
                        scheduleLogoutRetryAfterNetworkError()
                    }
                }
            }

            override fun onReceivedSslError(
                view: WebView?,
                sslHandler: SslErrorHandler?,
                error: android.net.http.SslError?
            ) {
                Log.w(TAG, "WebView SSL error stage=$stage primary=${error?.primaryError} url=${error?.url}")
                netCheckPageHasError = true
                super.onReceivedSslError(view, sslHandler, error)
            }

            override fun onPageCommitVisible(view: WebView?, url: String?) {
                super.onPageCommitVisible(view, url)
                if (
                    stage == Stage.CHECK_INTERNET &&
                    !googlePageLoadedInWebView &&
                    !netWorkingVerified &&
                    !netCheckPageHasError &&
                    isValidGoogleCheckUrl(url)
                ) {
                    verifyCheckInternetPageLoaded(url)
                }
            }

            override fun onPageFinished(
                view: WebView?,
                url: String?
            ) {
                webViewPageProgress = 100
                handler.removeCallbacks(portalLoadWatchdogRunnable)
                Log.d(TAG, "WebView onPageFinished stage=$stage url=$url err=$netCheckPageHasError")
                val finishedDomain = TerminalSanitizer.extractCleanDomain(url)
                if (finishedDomain != null && !netCheckPageHasError) {
                    TerminalMonitorBus.postVisitedDomain(finishedDomain, "WEBVIEW")
                }
                if (
                    !url.isNullOrBlank() &&
                    !url.startsWith("about:", ignoreCase = true) &&
                    !url.startsWith("chrome-error:", ignoreCase = true) &&
                    stage != Stage.CHECK_INTERNET &&
                    stage != Stage.IDLE
                ) {
                    stepOriginalPortalOpened = true
                }
                when (stage) {
                    Stage.LOGIN -> {
                        handler.removeCallbacks(autoLoginRetryRunnable)
                        val isErrorOrBlank = netCheckPageHasError ||
                            url.isNullOrBlank() ||
                            url == "about:blank" ||
                            url.startsWith("chrome-error:", ignoreCase = true)
                        if (isErrorOrBlank && PortalNetworkHelper.isValidHttpUrl(portalUrl)) {
                            if (portalLoadRetries < 4) {
                                portalLoadRetries++
                                workflowStatus("PORTAL LOAD RETRYING ($portalLoadRetries/4)...")
                                val expectedSession = workflowSessionId
                                handler.postDelayed({
                                    if (stage == Stage.LOGIN && workflowSessionId == expectedSession && !isFinishing && !isDestroyed) {
                                        connectivityManager?.let { cm ->
                                            val boundNet = PortalNetworkHelper.bindToWifiNetwork(
                                                cm,
                                                preservedWifiNetwork ?: portalNetwork
                                            )
                                            if (boundNet != null) {
                                                preservedWifiNetwork = boundNet
                                                portalNetwork = boundNet
                                            }
                                        }
                                        webView.loadUrl(portalUrl)
                                    }
                                }, 1400L)
                            } else {
                                portalLoadRetries = 0
                                workflowStatus("RE-DETECTING PORTAL LINK...")
                                val expectedSession = workflowSessionId
                                handler.postDelayed({
                                    if (stage == Stage.LOGIN && workflowSessionId == expectedSession && !isFinishing && !isDestroyed) {
                                        discoverPortalUrl(expectedSession)
                                    }
                                }, 1500L)
                            }
                        } else {
                            portalLoadRetries = 0
                            pageLoadingWaitCount = 0
                            tryAutoLogin()
                        }
                    }
                    Stage.CHECK_LOGIN -> {
                        handler.removeCallbacks(checkLoginRunnable)
                        checkPortalLogin()
                    }
                    Stage.DETECT_LOGOUT -> {
                        handler.removeCallbacks(detectLogoutRunnable)
                        detectLogoutControl()
                    }
                    Stage.LOGOUT -> {
                        logoutStartedWhileBackgrounded = false
                        if (awaitingLogoutPageReload) {
                            awaitingLogoutPageReload = false
                            handler.removeCallbacks(logoutRetryRunnable)
                            handler.removeCallbacks(fallbackBackgroundLogoutRunnable)
                            clickPortalLogout()
                        }
                    }
                    Stage.VERIFY_LOGOUT -> {
                        handler.removeCallbacks(verifyLogoutRunnable)
                        if (logoutVerifyRunning) {
                            if (!stepLogoutVerified) {
                                handler.postDelayed(verifyLogoutRunnable, 350L)
                            }
                        } else {
                            verifyPortalLogout()
                        }
                    }
                    Stage.WAIT_SECOND_LOGIN -> {
                        if (secondLoginButtonFound) {
                            handler.removeCallbacks(secondFormCheckRunnable)
                            checkSecondLoginForm()
                        } else {
                            handler.removeCallbacks(secondLoginAgentRunnable)
                            clickPortalLoginAgent()
                        }
                    }
                    Stage.CHECK_INTERNET -> verifyCheckInternetPageLoaded(url)
                    else -> Unit
                }
            }
        }
    }

    val graphHeightDp = when {
        screenHeightDp < 700f -> 125f
        screenHeightDp < 800f -> 140f
        else -> 160f
    }
    val trafficPanel = createPanel()

    trafficSummaryText = TextView(this).apply {
        text = "↓ DL: 0 B/s  •  ↑ UL: 0 B/s  •  PEAK: 0 B/s"
        textSize = 10f
        gravity = Gravity.CENTER
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(green)
        setPadding(dp(4f), dp(2f), dp(4f), dp(6f))
    }
    trafficPanel.addView(trafficSummaryText, matchWrap())

    trafficGraphView = LiveTrafficGraphView(this).apply {
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(graphHeightDp)
        )
    }
    trafficPanel.addView(trafficGraphView)

    secondLoginTimerStatus = panelText("LOGIN TIMER: NOT STARTED")
    secondLoginStageStatus = panelText("FREE DATA CANECTION: WAITING")

    routerPanel = LinearLayout(this)
    routerSsidText = TextView(this)
    routerStatusText = TextView(this)

    content.addView(title, matchWrap())
    content.addView(subtitle, matchWrap())
    content.addView(
        status,
        matchWrap().apply {
            setMargins(0, 0, 0, dp(4f))
        }
    )
    content.addView(dashboardColumns, matchWrap())
    content.addView(clockTextView(), matchWrap())
    content.addView(
        loginPanel,
        matchWrap().apply {
            setMargins(0, dp(2f), 0, dp(2f))
        }
    )

    val webViewPanel = createPanel().apply {
        visibility = View.GONE
    }
    webViewPanel.addView(panelHeading("🌐 LIVE PORTAL & AUTOMATION BROWSER"))
    webViewStatusText = panelText("DETECTION: WAITING | STAGE: IDLE\nURL: NONE")
    webViewPanel.addView(webViewStatusText)
    content.addView(webViewPanel, matchWrap())

    content.addView(webTitle, matchWrap())
    content.addView(trafficPanel, matchWrap())

    val footer = TextView(this).apply {
        text = "Copy Right ULTRA"
        gravity = Gravity.CENTER
        textSize = 10.5f
        setTextColor(cyan)
        setPadding(dp(5f), dp(8f), dp(5f), dp(8f))
    }

    content.addView(footer, matchWrap())

    val floatingBg = GradientDrawable(
        GradientDrawable.Orientation.TL_BR,
        intArrayOf(
            Color.argb(242, 4, 38, 28),
            Color.argb(245, 7, 56, 39),
            Color.argb(242, 4, 34, 24)
        )
    ).apply {
        cornerRadius = 22f * density
        setStroke((2f * density).toInt().coerceAtLeast(2), Color.rgb(0, 255, 155))
    }

    floatingConnectedBanner = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        background = floatingBg
        setPadding(
            (20 * density).toInt(),
            (13 * density).toInt(),
            (20 * density).toInt(),
            (13 * density).toInt()
        )
        elevation = 14f * density
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            outlineAmbientShadowColor = Color.rgb(0, 235, 145)
            outlineSpotShadowColor = Color.rgb(0, 255, 155)
        }
        visibility = View.GONE
        alpha = 0f

        addView(TextView(this@MainActivity).apply {
            text = "✓ CONNECTED SUCCESSFULLY"
            textSize = 15f
            typeface = Typeface.DEFAULT_BOLD
            letterSpacing = 0.06f
            gravity = Gravity.CENTER
            setTextColor(Color.rgb(0, 255, 158))
            setShadowLayer(12f, 0f, 0f, Color.argb(190, 0, 255, 150))
        })

        addView(TextView(this@MainActivity).apply {
            text = "INTERNET VERIFIED • VPN CONNECTED"
            textSize = 10.5f
            typeface = Typeface.DEFAULT_BOLD
            letterSpacing = 0.08f
            gravity = Gravity.CENTER
            setTextColor(Color.rgb(185, 255, 228))
            setPadding(0, (4 * density).toInt(), 0, 0)
        })
    }

    val hostOverlay = FrameLayout(this)
    (webView.parent as? ViewGroup)?.removeView(webView)
    hostOverlay.addView(
        webView,
        FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        )
    )
    hostOverlay.addView(
        scroll,
        FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        )
    )
    hostOverlay.addView(
        floatingConnectedBanner,
        FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ).apply {
            gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            setMargins(
                (14 * density).toInt(),
                0,
                (14 * density).toInt(),
                (16 * density).toInt()
            )
        }
    )

    root.addView(
        hostOverlay,
        LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0,
            1f
        )
    )
    root.isClickable = true
    setContentView(root)

    readCredentials()?.let {  
        userInput.setText(it.first)  
        passwordInput.setText(it.second)  
    }  
}  

private fun createPanel(): LinearLayout {
    val d = resources.displayMetrics.density
    fun dp(v: Float) = (v * d).toInt().coerceAtLeast(1)
    return LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        setPadding(dp(7f), dp(5f), dp(7f), dp(5f))
        background = GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(
                Color.rgb(10, 26, 48),
                Color.rgb(5, 14, 30)
            )
        ).apply {
            cornerRadius = 12f * d
            setStroke((1.1f * d).toInt().coerceAtLeast(1), Color.argb(175, 0, 225, 255))
        }
    }
}

private fun panelHeading(value: String): TextView {
    val d = resources.displayMetrics.density
    fun dp(v: Float) = (v * d).toInt().coerceAtLeast(1)
    return TextView(this).apply {
        text = value
        textSize = 10.5f
        gravity = Gravity.CENTER
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(cyan)
        setPadding(dp(2f), 0, dp(2f), dp(2f))
    }
}

private fun panelText(value: String): TextView {
    val d = resources.displayMetrics.density
    fun dp(v: Float) = (v * d).toInt().coerceAtLeast(1)
    return TextView(this).apply {
        text = value
        textSize = 9.5f
        gravity = Gravity.CENTER
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(green)
        setLineSpacing(dp(1.5f).toFloat(), 1f)
        setPadding(dp(3f), dp(2f), dp(3f), dp(2f))
    }
}

private fun clockTextView(): TextView {
    val d = resources.displayMetrics.density
    fun dp(v: Float) = (v * d).toInt().coerceAtLeast(1)
    clockText = TextView(this).apply {
        text = "PHONE TIME: --"
        textSize = 9.5f
        gravity = Gravity.CENTER
        setTextColor(cyan)
        setPadding(dp(4f), dp(2f), dp(4f), dp(2f))
    }
    return clockText
}  

private fun updateClock() {  
    if (!::clockText.isInitialized) return  

    val now = java.text.SimpleDateFormat(  
        "dd MMM yyyy  •  hh:mm:ss a",  
        Locale.getDefault()  
    ).format(java.util.Date())  

    clockText.text = "PHONE DATE / TIME: $now"  
}  

private fun showActivationPopup() {  
    if (activationPopup?.isShowing == true) return  

    val box = LinearLayout(this).apply {  
        orientation = LinearLayout.VERTICAL  
        setPadding(24, 18, 24, 12)  
        background = GradientDrawable().apply {  
            setColor(Color.rgb(5, 17, 35))  
            cornerRadius = 20f  
            setStroke(2, cyan)  
        }  
    }  

    val heading = TextView(this).apply {  
        text = "ULTRA ACTIVATION"  
        textSize = 19f  
        gravity = Gravity.CENTER  
        typeface = Typeface.DEFAULT_BOLD  
        setTextColor(cyan)  
        setPadding(5, 8, 5, 12)  
    }  

    val details = TextView(this).apply {  
        text = ActivationManager.detailedStatusText(this@MainActivity) +  
            "\n\n${if (ActivationManager.hasAccess(this@MainActivity)) "ACTIVATION: ON" else "ACTIVATION: OFF"}"  
        textSize = 13f  
        gravity = Gravity.CENTER  
        setTextColor(green)  
        setPadding(5, 12, 5, 15)  
    }  

    val addKey = makeButton("ADD ANOTHER KEY") {  
        activationPopup?.dismiss()  
        ActivationManager.showAddKeyDialog(this) {  
            updateActivationStatus()  
        }  
    }  

    val buy = makeButton("BUY NEW ACTIVATION KEY") {  
        activationPopup?.dismiss()
        openPackagePurchase()  
    }  

    val joinWhatsApp = makeButton("JOIN WHATSAPP GROUP") {
        activationPopup?.dismiss()
        openWhatsAppGroup()
    }.apply {
        contentDescription = "Join WhatsApp Group"
        background = rounded(Color.rgb(18, 140, 126), Color.rgb(37, 211, 102))
        setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.ic_whatsapp, 0, 0, 0)
        compoundDrawablePadding = (8 * resources.displayMetrics.density).toInt().coerceAtLeast(1)
        val minTouch = (48 * resources.displayMetrics.density).toInt().coerceAtLeast(1)
        minHeight = minTouch
        minimumHeight = minTouch
    }

    val close = makeButton("CLOSE") {  
        activationPopup?.dismiss()  
    }  

    box.addView(heading)  
    box.addView(details)  
    box.addView(addKey)  
    box.addView(buy)  
    box.addView(joinWhatsApp)
    box.addView(close)  

    activationPopup = AlertDialog.Builder(this)  
        .setView(box)  
        .create()  

    activationPopup?.window?.setBackgroundDrawableResource(  
        android.R.color.transparent  
    )  

    activationPopup?.show()  
}  

private fun updateActivationStatus() {  
    if (::licenseDetails.isInitialized) {  
        licenseDetails.text =  
            "ULTRA ACTIVATION\n" +  
            ActivationManager.statusText(this) +  
            "\n" +  
            if (ActivationManager.hasAccess(this)) {  
                "STATUS: ACTIVE"  
            } else {  
                "STATUS: INACTIVE"  
            }  
    }  
    syncTerminalLicenseMetrics(emitEvent = false)
}  

private fun refreshIpLocationIfNeeded(force: Boolean = false) {
    if (!appInitialized || isFinishing || isDestroyed) return
    val now = SystemClock.elapsedRealtime()
    val vpnNow = isVpnConnected()
    val vpnChanged = vpnNow != lastKnownVpnForIp

    if (force || vpnChanged || (now - lastIpFetchAt >= 4000L)) {
        lastKnownVpnForIp = vpnNow
        updateIpDetails()
    }
}

private fun updateIpDetails() {  
    if (!::ipDetails.isInitialized) return  

    lastIpFetchAt = SystemClock.elapsedRealtime()
    lastKnownVpnForIp = isVpnConnected()

    ipDetails.text =  
        "PUBLIC IP: CHECKING...\nCOUNTRY: --\nCITY: --\nISP: --\nVPN: CHECKING..."  

    if (::globeLocationDetails.isInitialized) {
        globeLocationDetails.text = "📍 LOCATION: CHECKING...\nIP: --"
        globeLocationDetails.setTextColor(cyan)
    }

    metadataExecutor.execute {  
        var data: JSONObject? = null  

        try {  
            val c = URL("https://ipwho.is/")  
                .openConnection() as HttpURLConnection  

            c.connectTimeout = 9000  
            c.readTimeout = 9000  
            c.setRequestProperty("User-Agent", "UltraLoader/1.0")  

            val body = c.inputStream.bufferedReader()  
                .use { it.readText() }  

            c.disconnect()  
            data = JSONObject(body)  
        } catch (_: Exception) {  
        }  

        val success = data?.optBoolean("success", false) == true  

        val ip = if (success) data?.optString("ip").orEmpty().ifBlank { "Unavailable" } else "Unavailable"  
        val country = if (success) data?.optString("country").orEmpty().ifBlank { "Unavailable" } else "Unavailable"  
        val countryCode = if (success) data?.optString("country_code").orEmpty() else ""
        val city = if (success) data?.optString("city").orEmpty().ifBlank { "Unavailable" } else "Unavailable"  
        val isp = if (success) {  
            data?.optJSONObject("connection")?.optString("isp")  
        } else "Unavailable"  

        val hasCoords = success &&
            data?.has("latitude") == true &&
            data.has("longitude")
        val lat = if (hasCoords) data?.optDouble("latitude", 0.0) ?: 0.0 else 0.0
        val lon = if (hasCoords) data?.optDouble("longitude", 0.0) ?: 0.0 else 0.0

        runOnUiThread {  
            if (!::ipDetails.isInitialized) return@runOnUiThread  

            val vpnConnected = isVpnConnected()

            ipDetails.text =  
                "PUBLIC IP: $ip\n" +  
                "COUNTRY: $country\n" +  
                "CITY: $city\n" +  
                "ISP: ${isp ?: "Unavailable"}\n" +  
                "VPN: ${if (vpnConnected) "CONNECTED" else "DISCONNECTED"}"  

            ipDetails.setTextColor(  
                if (vpnConnected) green else cyan  
            )  

            if (::globeView.isInitialized) {
                val shortLabel = when {
                    city != "Unavailable" && countryCode.isNotBlank() -> "$city, $countryCode"
                    country != "Unavailable" -> country
                    else -> ""
                }
                globeView.setLiveLocation(
                    available = hasCoords,
                    lat = lat,
                    lon = lon,
                    label = shortLabel,
                    vpnConnected = vpnConnected
                )
            }

            if (::globeLocationDetails.isInitialized) {
                globeLocationDetails.text = if (success) {
                    val place = listOf(city, country)
                        .filter { it.isNotBlank() && it != "Unavailable" }
                        .joinToString(", ")
                        .ifBlank { "Detected" }
                    "📍 $place\nIP: $ip\n${if (vpnConnected) "🛡 VPN CONNECTED" else "🌐 DIRECT IP"}"
                } else {
                    "📍 LOCATION: UNAVAILABLE\nIP: Offline"
                }
                globeLocationDetails.setTextColor(
                    if (success && vpnConnected) green else cyan
                )
            }

            if (success && ip != "Unavailable") {
                terminalFeed.ipFetchUnavailable = false
                if (vpnConnected) {
                    val changed = vpnPublicIp != ip
                    vpnPublicIp = ip
                    terminalFeed.vpnPublicIp = ip
                    terminalFeed.vpnGeo = countryCode.ifBlank { country }
                    if (changed) {
                        val geoTag = countryCode.takeIf { it.isNotBlank() }?.let { " ($it)" }.orEmpty()
                        pushTerminalEvent("VPN IP: $ip$geoTag", green)
                    }
                } else {
                    val changed = preVpnPublicIp != ip
                    preVpnPublicIp = ip
                    terminalFeed.preVpnPublicIp = ip
                    terminalFeed.preVpnGeo = countryCode.ifBlank { country }
                    if (changed) {
                        val geoTag = countryCode.takeIf { it.isNotBlank() }?.let { " ($it)" }.orEmpty()
                        pushTerminalEvent("PRE-VPN IP: $ip$geoTag", cyan)
                    }
                }
            } else {
                terminalFeed.ipFetchUnavailable = true
                pushTerminalEvent(
                    if (vpnConnected) "VPN IP: UNAVAILABLE" else "PRE-VPN IP: UNAVAILABLE",
                    red
                )
            }
        }  
    }  
}  

private fun updateDeviceDataUsage() {  
    if (!::dataDetails.isInitialized) return  

    if (!dataUsageSupported) {  
        dataDetails.text = "PHONE DATA COUNTER NOT AVAILABLE"  
        dataDetails.setTextColor(red)  
        return  
    }  

    val rx = TrafficStats.getTotalRxBytes()  
    val tx = TrafficStats.getTotalTxBytes()  

    if (  
        rx == TrafficStats.UNSUPPORTED.toLong() ||  
        tx == TrafficStats.UNSUPPORTED.toLong()  
    ) {  
        dataDetails.text = "DATA COUNTER NOT AVAILABLE"  
        dataDetails.setTextColor(red)  
        return  
    }  

    val download = (rx - dataBaselineRx).coerceAtLeast(0L)  
    val upload = (tx - dataBaselineTx).coerceAtLeast(0L)  

    val rxSpeed = (rx - lastRx).coerceAtLeast(0L)  
    val txSpeed = (tx - lastTx).coerceAtLeast(0L)  

    lastRx = rx  
    lastTx = tx  

    dataDetails.text =  
        "↓ ${formatSize(download)}  •  ↑ ${formatSize(upload)}\n" +  
        "TOT: ${formatSize(download + upload)}  •  ${formatSize(rxSpeed + txSpeed)}/s"  

    dataDetails.setTextColor(green)  

    val combinedSpeed = rxSpeed + txSpeed
    if (combinedSpeed > peakSpeedBps) {
        peakSpeedBps = combinedSpeed
    }

    if (::trafficGraphView.isInitialized) {
        trafficGraphView.addSample(rxSpeed, txSpeed)
    }

    val vpnNow = isVpnConnected()
    syncTerminalVpnState(vpnNow)
    refreshNetworkTelemetry(emitOnChange = true)
    refreshSystemMetrics(null)
    syncTerminalLicenseMetrics(emitEvent = false)
    terminalFeed.totalDownloadBytes = download
    terminalFeed.totalUploadBytes = upload
    terminalFeed.extMonitorPermissionGranted = isVpnAutoConnectEnabled()

    if (::hackingTerminalView.isInitialized) {
        hackingTerminalView.updateLiveTelemetry(rxSpeed, txSpeed, vpnNow, netWorkingVerified)
    }

    if (::cyberRadarView.isInitialized) {
        cyberRadarView.updateTelemetry(rxSpeed, txSpeed, vpnNow)
    }

    if (::radarStatusText.isInitialized) {
        val stateLabel = if (vpnNow) "SHIELD: VPN LOCKED" else "SIGNAL: DIRECT LINK"
        val flowLabel = if (combinedSpeed > 0L) "FLOW: ${formatSize(combinedSpeed)}/s" else "FLOW: STANDBY"
        radarStatusText.text = "$stateLabel\n$flowLabel"
        radarStatusText.setTextColor(if (vpnNow) green else cyan)
    }

    if (::trafficSummaryText.isInitialized) {
        trafficSummaryText.text =
            "↓ DL: ${formatSize(rxSpeed)}/s  •  ↑ UL: ${formatSize(txSpeed)}/s  •  PEAK: ${formatSize(peakSpeedBps)}/s"
    }
}

private fun openDefaultBrowserSettings() {
    val attempts = mutableListOf<Intent>()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        attempts.add(Intent(android.provider.Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS))
    }
    attempts.add(
        Intent(
            android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:$packageName")
        )
    )
    attempts.add(Intent(android.provider.Settings.ACTION_SETTINGS))

    for (intent in attempts) {
        try {
            startActivity(intent)
            return
        } catch (_: Exception) {
        }
    }
    toast("Unable to open Default Browser settings")
}  

private fun formatSize(bytes: Long): String {  
    if (bytes <= 0L) return "0 B"  

    val kb = bytes / 1024.0  
    val mb = kb / 1024.0  
    val gb = mb / 1024.0  

    return when {  
        gb >= 1 -> String.format(Locale.US, "%.2f GB", gb)  
        mb >= 1 -> String.format(Locale.US, "%.2f MB", mb)  
        kb >= 1 -> String.format(Locale.US, "%.2f KB", kb)  
        else -> "$bytes B"  
    }  
}  

private fun rounded(  
    color: Int,  
    stroke: Int  
): GradientDrawable {  
    return GradientDrawable().apply {  
        setColor(color)  
        cornerRadius = 17f  
        setStroke(1, stroke)  
    }  
}  

private fun matchWrap() =  
    LinearLayout.LayoutParams(  
        LinearLayout.LayoutParams.MATCH_PARENT,  
        LinearLayout.LayoutParams.WRAP_CONTENT  
    )  

private fun makeEditText(
    hintText: String,
    password: Boolean
): EditText {
    val d = resources.displayMetrics.density
    fun dp(v: Float) = (v * d).toInt().coerceAtLeast(1)
    return EditText(this).apply {
        hint = hintText
        setSingleLine(true)
        setTextColor(Color.WHITE)
        setHintTextColor(Color.LTGRAY)
        textSize = 12f
        minHeight = dp(36f)
        minimumHeight = dp(36f)
        setPadding(dp(10f), dp(5f), dp(10f), dp(5f))

        if (password) inputType = 129

        background = rounded(panel, cyan)

        layoutParams = matchWrap().apply {
            setMargins(0, dp(2f), 0, dp(2f))
        }
    }
}

private fun makeButton(
    label: String,
    action: () -> Unit
): Button {
    val d = resources.displayMetrics.density
    fun dp(v: Float) = (v * d).toInt().coerceAtLeast(1)
    return Button(this).apply {
        text = label
        isAllCaps = false
        textSize = 11f
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(Color.WHITE)
        background = rounded(Color.rgb(8, 48, 68), cyan)
        setPadding(dp(7f), dp(6f), dp(7f), dp(6f))

        layoutParams = matchWrap().apply {
            setMargins(0, dp(3f), 0, dp(3f))
        }

        setOnClickListener { action() }
    }
}

private fun updateRouterInfo(latestCapabilities: NetworkCapabilities? = null) {
    // Router information UI removed per user request
}

private fun isHiddenUiStatus(raw: String?): Boolean {
    return StatusDisplayFilter.isHiddenLoginLogoutStatus(raw)
}

private fun statusText(message: String, color: Int) {  
    if (color == red) {
        Log.w(TAG, "Workflow status alert (hidden on UI): $message")
    } else {
        Log.d(TAG, "Workflow status update: $message")
    }
    updateWebViewStatusDisplay(message)
    if (!::status.isInitialized) return

    if (netWorkingVerified) {
        status.text = "● CONNECTED"
        status.setTextColor(green)
        return
    }

    status.text = "● PLEASE WAIT TO CONNECT"
    status.setTextColor(cyan)
}

private fun workflowStatus(logDetail: String) {
    Log.d(TAG, "Stage[$stage]: $logDetail")
    updateWebViewStatusDisplay(logDetail)
    if (!::status.isInitialized) return

    if (netWorkingVerified) {
        status.text = "● CONNECTED"
        status.setTextColor(green)
        return
    }

    status.text = "● PLEASE WAIT TO CONNECT"
    status.setTextColor(cyan)
}

private fun updateWebViewStatusDisplay(stageDetail: String? = null) {
    if (!::webViewStatusText.isInitialized) return
    val vpn = if (isVpnConnected() || NetworkStatusManager.vpnConnected.value == true) "VPN:ON" else "VPN:OFF"
    val visibleState = if (netWorkingVerified) "CONNECTED" else "PLEASE WAIT TO CONNECT"
    webViewStatusText.text = "$visibleState • $vpn"
}

private fun showFloatingConnectedStatus() {
    if (!::floatingConnectedBanner.isInitialized || isFinishing || isDestroyed) return
    floatingConnectedBanner.visibility = View.VISIBLE
    floatingConnectedBanner.bringToFront()
    if (floatingMoveAnimator?.isRunning == true) {
        floatingConnectedBanner.alpha = 1f
        return
    }

    val density = resources.displayMetrics.density
    floatingConnectedBanner.animate().cancel()
    floatingConnectedBanner.alpha = 1f
    floatingConnectedBanner.translationY = 18f * density
    floatingConnectedBanner.animate()
        .alpha(1f)
        .translationY(0f)
        .setDuration(380L)
        .withEndAction {
            if (isFinishing || isDestroyed || !netWorkingVerified) return@withEndAction
            floatingConnectedBanner.alpha = 1f
            floatingMoveAnimator?.cancel()
            floatingMoveAnimator = ObjectAnimator.ofFloat(
                floatingConnectedBanner,
                "translationY",
                0f,
                -7f * density
            ).apply {
                duration = 1700L
                repeatCount = ValueAnimator.INFINITE
                repeatMode = ValueAnimator.REVERSE
                interpolator = AccelerateDecelerateInterpolator()
                start()
            }

            floatingGlowAnimator?.cancel()
            floatingGlowAnimator = ValueAnimator.ofFloat(0.92f, 1.0f).apply {
                duration = 1400L
                repeatCount = ValueAnimator.INFINITE
                repeatMode = ValueAnimator.REVERSE
                interpolator = AccelerateDecelerateInterpolator()
                addUpdateListener { anim ->
                    val v = anim.animatedValue as Float
                    floatingConnectedBanner.alpha = v
                    val bg = floatingConnectedBanner.background as? GradientDrawable
                    val strokeAlpha = (165 + (90 * ((v - 0.92f) / 0.08f))).toInt().coerceIn(150, 255)
                    bg?.setStroke(
                        (2f * density).toInt().coerceAtLeast(2),
                        Color.argb(strokeAlpha, 0, 255, 155)
                    )
                }
                start()
            }
        }
        .start()
}

private fun hideFloatingConnectedStatus() {
    floatingMoveAnimator?.cancel()
    floatingMoveAnimator = null
    floatingGlowAnimator?.cancel()
    floatingGlowAnimator = null
    if (::floatingConnectedBanner.isInitialized) {
        floatingConnectedBanner.animate().cancel()
        floatingConnectedBanner.visibility = View.GONE
        floatingConnectedBanner.alpha = 0f
        floatingConnectedBanner.translationY = 0f
    }
}

private fun toast(message: String) {  
    Toast.makeText(this, message, Toast.LENGTH_LONG).show()  
}  

private fun openPackagePurchase() {
    ActivationManager.openPurchaseScreen(this)
}

private fun openWhatsAppGroup() {
    ActivationManager.openWhatsAppGroup(this)
}  

private fun checkActivationBeforeAction(): Boolean {  
    if (ActivationManager.hasAccess(this)) {  
        updateActivationStatus()  
        return true  
    }  

    ActivationManager.requireActivation(this) {  
        updateActivationStatus()  
    }  
    return false  
}  

private fun requestStartupPermissions(forceLocationPrompt: Boolean = false) {  
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return
    val toRequest = mutableListOf<String>()

    if (
        !forceLocationPrompt &&
        Build.VERSION.SDK_INT >= 33 &&
        checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) {
        toRequest.add(Manifest.permission.POST_NOTIFICATIONS)
    }

    if (
        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED
    ) {
        toRequest.add(Manifest.permission.ACCESS_FINE_LOCATION)
    }

    if (toRequest.isNotEmpty()) {
        requestPermissions(toRequest.toTypedArray(), 501)
    }
}  

private fun isNotificationAccessEnabled(): Boolean {
    return try {
        val enabled = android.provider.Settings.Secure.getString(
            contentResolver,
            "enabled_notification_listeners"
        ).orEmpty()
        enabled.contains(packageName)
    } catch (_: Exception) {
        false
    }
}

private fun updateNotificationAccessButton() {
    if (!::notifAccessButton.isInitialized) return
    notifAccessButton.visibility =
        if (isNotificationAccessEnabled()) View.GONE else View.VISIBLE
}

private fun isVpnAutoConnectEnabled(): Boolean {
    return VpnAutoConnectService.isEnabled(this)
}

private fun updateVpnAutoAccessButton() {
    if (!::vpnAutoAccessButton.isInitialized) return
    vpnAutoAccessButton.visibility =
        if (isVpnAutoConnectEnabled()) View.GONE else View.VISIBLE
}

private fun openVpnAutoConnectSettings() {
    AlertDialog.Builder(this)
        .setTitle("Enable Auto Thunder VPN Connect")
        .setMessage(
            "Enable 'Ultra Loader Auto VPN Connect' in Accessibility Settings so Ultra Loader " +
                "can automatically tap Connect in Thunder VPN and return to Ultra Loader for portal logout."
        )
        .setPositiveButton("OPEN SETTINGS") { _, _ ->
            try {
                startActivity(
                    Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS)
                )
            } catch (_: Exception) {
                toast("Unable to open Accessibility settings")
            }
        }
        .setNegativeButton("LATER", null)
        .show()
}

private fun requestWifiNotificationAccess() {
    if (isNotificationAccessEnabled()) return

    val prefs = getSharedPreferences("wifi_notification_links", MODE_PRIVATE)

    if (prefs.getBoolean("access_prompt_shown", false)) return

    prefs.edit().putBoolean("access_prompt_shown", true).apply()

    AlertDialog.Builder(this)
        .setTitle("Enable Wi-Fi Link Detection")
        .setMessage(
            "Allow Ultra Loader to read URLs displayed in Wi-Fi " +
                "connection and portal notifications. Enable Notification Access."
        )
        .setPositiveButton("OPEN SETTINGS") { _, _ ->
            try {
                startActivity(
                    Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS")
                )
            } catch (_: Exception) {
                toast("Unable to open Notification Access settings")
            }
        }
        .setNegativeButton("LATER", null)
        .show()
}

private fun startMonitorService(refresh: Boolean = false) {  
    try {  
        val i = Intent(this, PortalMonitorService::class.java).apply {
            if (refresh) {
                action = PortalMonitorService.ACTION_REFRESH_NOTIFICATIONS
            }
        }

        if (Build.VERSION.SDK_INT >= 26) {  
            startForegroundService(i)  
        } else {  
            startService(i)  
        }  
    } catch (e: Exception) {  
        Log.e(TAG, "Failed to start PortalMonitorService", e)
        statusText("● WIFI MONITOR NOT STARTED", red)  
    }  
}

override fun onRequestPermissionsResult(
    requestCode: Int,
    permissions: Array<out String>,
    grantResults: IntArray
) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)

    if (requestCode == 501) {
        for (i in permissions.indices) {
            if (permissions[i] == Manifest.permission.POST_NOTIFICATIONS &&
                grantResults.getOrNull(i) == PackageManager.PERMISSION_GRANTED
            ) {
                startMonitorService(refresh = true)
            }
            if (permissions[i] == Manifest.permission.ACCESS_FINE_LOCATION &&
                grantResults.getOrNull(i) == PackageManager.PERMISSION_GRANTED
            ) {
                updateRouterInfo()
            }
        }
    }
}  

private fun showCredentialDialog(resumeLoginAfterSave: Boolean = false) {
    val box = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(20, 8, 20, 5)
    }

    val user = EditText(this).apply {
        hint = "User ID"
        setSingleLine(true)
    }

    val pass = EditText(this).apply {
        hint = "Password"
        inputType = 129
        setSingleLine(true)
    }

    box.addView(user)
    box.addView(pass)

    AlertDialog.Builder(this)
        .setTitle("Portal Login")
        .setMessage("Enter your Portal User ID and Password.")
        .setView(box)
        .setPositiveButton("SAVE") { _, _ ->
            val u = user.text.toString().trim()
            val p = pass.text.toString()

            if (u.isNotBlank() && p.isNotBlank()) {
                if (saveCredentials(u, p)) {
                    userInput.setText(u)
                    passwordInput.setText(p)
                    if (resumeLoginAfterSave && stage == Stage.LOGIN) {
                        tryAutoLogin()
                    } else {
                        startPortalProcess(userInitiated = true)
                    }
                } else {
                    toast("Unable to save credentials")
                }
            } else {
                toast("Both fields are required")
            }
        }
        .setNegativeButton("CANCEL") { _, _ ->
            if (resumeLoginAfterSave && stage == Stage.LOGIN) {
                stage = Stage.IDLE
                statusText("● PORTAL CREDENTIALS REQUIRED", red)
            }
        }
        .show()
}

private fun cancelWorkflowCallbacks() {
    vpnReturnDelayPending = false
    handler.removeCallbacks(portalDiscoveryRetryRunnable)
    handler.removeCallbacks(portalLoadWatchdogRunnable)
    handler.removeCallbacks(autoLoginRetryRunnable)
    handler.removeCallbacks(checkLoginRunnable)
    handler.removeCallbacks(detectLogoutRunnable)
    handler.removeCallbacks(vpnWaitPollRunnable)
    handler.removeCallbacks(vpnFallbackTimeoutRunnable)
    handler.removeCallbacks(fallbackBackgroundLogoutRunnable)
    handler.removeCallbacks(vpnReturnLogoutDelayRunnable)
    handler.removeCallbacks(logoutRetryRunnable)
    handler.removeCallbacks(verifyLogoutRunnable)
    handler.removeCallbacks(secondLoginAgentRunnable)
    handler.removeCallbacks(secondFormCheckRunnable)
    handler.removeCallbacks(liveNetCheckRunnable)
    handler.removeCallbacks(netCheckRefreshRunnable)
    handler.removeCallbacks(netCheckPageTimeoutRunnable)
}

private fun persistDetectedLogoutControl(control: DetectedLogoutControl?) {
    try {
        val prefs = getSharedPreferences(WifiNotificationListener.PREFS, Context.MODE_PRIVATE)
        if (control == null) {
            prefs.edit().remove("detected_logout_json").apply()
        } else {
            prefs.edit().putString("detected_logout_json", control.toJson()).apply()
        }
    } catch (_: Exception) {
    }
}

private fun restorePersistedLogoutControl() {
    try {
        val prefs = getSharedPreferences(WifiNotificationListener.PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString("detected_logout_json", null)
        if (detectedLogoutControl == null) {
            detectedLogoutControl = DetectedLogoutControl.fromJson(raw)
        }
        if (activeSessionUrl.isNullOrBlank()) {
            val savedSession = WifiNotificationListener.getSessionCapturedPortal(this)
            if (savedSession != null) {
                activeSessionUrl = savedSession.first
                activeDetectionType = savedSession.second
                if (portalUrl.isBlank()) {
                    portalUrl = savedSession.first
                }
            }
        }
    } catch (_: Exception) {
    }
}

private fun clearPersistedLogoutControl() {
    persistDetectedLogoutControl(null)
}

private fun checkExistingWifiPortalOnStartup() {
    if (startupPortalChecked || !appInitialized) return
    startupPortalChecked = true
    val sessionAtStart = workflowSessionId

    portalExecutor.execute {
        if (sessionAtStart != workflowSessionId) return@execute
        val cm = connectivityManager
            ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).also {
                connectivityManager = it
            }

        val wifi = PortalNetworkHelper.findWifiNetwork(cm) ?: return@execute
        val fingerprint = PortalNetworkHelper.getWifiSessionFingerprint(this, cm, wifi)
        val gatewayIp = getWifiGatewayIp(cm, wifi)
        if (!fingerprint.isNullOrBlank()) {
            activeWifiFingerprint = fingerprint
        }
        preservedWifiNetwork = wifi
        portalNetwork = wifi

        // Scan any active Wi-Fi notifications already present before Ultra Loader launched.
        WifiNotificationListener.scanActiveNotificationsNow(notifyService = false)

        val prefs = getSharedPreferences(WifiNotificationListener.PREFS, Context.MODE_PRIVATE)
        val pendingType = prefs.getString("pending_detection_type", null)
        val sessionCaptured = WifiNotificationListener.getSessionCapturedPortal(this, fingerprint)
        val capPortalUrl = PortalNetworkHelper.getCaptivePortalUrl(cm, wifi, preferVenue = false)
            ?.takeIf { PortalNetworkHelper.isUsablePortalUrl(it) }
        val capVenueUrl = PortalNetworkHelper.getCaptivePortalUrl(cm, wifi, preferVenue = true)
            ?.takeIf { PortalNetworkHelper.isUsablePortalUrl(it) }

        val capPreferred = if (pendingType == WifiNotificationListener.TYPE_VIEW_WEBSITE) {
            capVenueUrl ?: capPortalUrl
        } else {
            capPortalUrl ?: capVenueUrl
        }

        val sessionUsableUrl = sessionCaptured?.first
            ?.takeIf { PortalNetworkHelper.isUsablePortalUrl(it) }

        val probedPortalUrl = if (sessionUsableUrl == null && capPreferred == null) {
            PortalNetworkHelper.probeCaptivePortalUrl(cm, wifi, gatewayIp)
                ?.takeIf { PortalNetworkHelper.isUsablePortalUrl(it) }
        } else {
            null
        }

        val resolvedUrl = sessionUsableUrl
            ?: capPreferred
            ?: probedPortalUrl

        val resolvedType = sessionCaptured?.second
            ?: pendingType
            ?: if (!capVenueUrl.isNullOrBlank()) {
                WifiNotificationListener.TYPE_VIEW_WEBSITE
            } else {
                WifiNotificationListener.TYPE_PORTAL_LOGIN
            }

        if (sessionAtStart == workflowSessionId &&
            !resolvedUrl.isNullOrBlank() &&
            PortalNetworkHelper.isUsablePortalUrl(resolvedUrl)
        ) {
            Log.i(TAG, "Startup portal detection resolved URL=$resolvedUrl type=$resolvedType fp=$fingerprint")
            WifiNotificationListener.markSessionCaptured(this, resolvedUrl, resolvedType, fingerprint)
            NetworkStatusManager.updateDetectionType(resolvedType, resolvedUrl)
            runOnUiThread {
                if (sessionAtStart == workflowSessionId && !isFinishing && !isDestroyed && stage == Stage.IDLE) {
                    handleDetectedPortalLaunch(
                        resolvedUrl,
                        resolvedType,
                        System.currentTimeMillis(),
                        forceIfIdleOrFinished = false
                    )
                }
            }
        }
    }
}

private fun startPortalProcess(userInitiated: Boolean = false) {
    if (!checkActivationBeforeAction()) {
        Log.w(TAG, "startPortalProcess blocked: activation check failed")
        return
    }

    val currentSession = ++workflowSessionId
    Log.i(TAG, "startPortalProcess(userInitiated=$userInitiated, session=$currentSession)")

    autoLaunchConsumedForWifiSession = true
    if (userInitiated) {
        completedSessionUrl = null
    }

    cancelWorkflowCallbacks()
    resetVpnFallbackState()
    VpnAutomationBridge.disarm()
    PortalMonitorService.cancelVpnReturnNotification(this)
    hideFloatingConnectedStatus()

    dashboardShown = false
    stage = Stage.LOGIN
    loginSubmitted = false
    vpnOpened = false
    vpnOpenedAtMs = 0L
    vpnDialogShown = false
    awaitingLogoutPageReload = false
    detectedLogoutControl = null
    clearPersistedLogoutControl()

    stepNotificationUrlDetected = false
    stepOriginalPortalOpened = false
    stepLoginCompleted = false
    stepLogoutControlDetected = false
    stepVpnConnectedConfirmed = false
    stepReturnedFromVpnToWebView = false
    stepLogoutVerified = false
    stepSecondSignInCompleted = false
    googlePageLoadedInWebView = false
    realInternetProbeVerified = false
    vpnReturnDelayPending = false
    webViewPageProgress = 0

    vpnDialog?.dismiss()
    vpnDialog = null
    portalLinkDialog?.dismiss()
    portalLinkDialog = null

    stopSecondLoginTimer()
    secondLoginElapsedSeconds = 0L

    secondLoginTimerStatus.text = "SECOND LOGIN TIMER: NOT STARTED"
    secondLoginStageStatus.text = "LOGIN STAGE: WAITING"

    autoLoginAttempts = 0
    pageLoadingWaitCount = 0
    portalLoadRetries = 0
    loginVerifyAttempts = 0
    logoutDetectAttempts = 0
    logoutSearchAttempts = 0
    logoutSearchStartedAt = 0L
    lastLogoutPageReloadAt = 0L
    logoutVerifyAttempts = 0
    loginActionSearchAttempts = 0
    secondFormSearchAttempts = 0
    autoLoginLinkClicks = 0
    secondLoginButtonFound = false

    logoutDetectRunning = false
    logoutSearchRunning = false
    logoutVerifyRunning = false
    loginActionSearchRunning = false
    secondFormCheckRunning = false
    netCheckRunning = false
    netWorkingVerified = false
    netCheckPageHasError = false
    netCheckRefreshAttempt = 0
    if (::webView.isInitialized) {
        webView.settings.cacheMode = WebSettings.LOAD_DEFAULT
    }

    try {
        getSharedPreferences(WifiNotificationListener.PREFS, Context.MODE_PRIVATE)
            .edit()
            .putBoolean("pending_auto_start", false)
            .apply()
    } catch (_: Exception) {
    }

    workflowStatus("CONNECTING, PLEASE WAIT...")
    pushTerminalEvent("PORTAL LOADING...", cyan, allowPortalWord = true)

    discoverPortalUrl(currentSession)
}  

private fun getWifiGatewayIp(manager: ConnectivityManager, network: Network?): String? {
    return PortalNetworkHelper.getWifiGatewayIp(this, manager, network)
}

private fun discoverPortalUrl(expectedSessionId: Long = workflowSessionId) {
    portalExecutor.execute {
        if (expectedSessionId != workflowSessionId) return@execute

        val manager = connectivityManager
            ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).also {
                connectivityManager = it
            }

        val wifi = PortalNetworkHelper.findWifiNetwork(manager)
        val network = wifi ?: manager.activeNetwork
        if (wifi != null) {
            preservedWifiNetwork = wifi
        }
        portalNetwork = wifi ?: network

        val fingerprint = PortalNetworkHelper.getWifiSessionFingerprint(this, manager, wifi)
        if (!fingerprint.isNullOrBlank()) {
            activeWifiFingerprint = fingerprint
        }
        val gatewayIp = getWifiGatewayIp(manager, wifi ?: network)

        val prefs = getSharedPreferences(
            WifiNotificationListener.PREFS,
            Context.MODE_PRIVATE
        )

        var found: String? = null

        // 1. Check active session URL or notification-captured URL for the CURRENT Wi-Fi fingerprint
        val activeUrl = activeSessionUrl
        if (PortalNetworkHelper.isUsablePortalUrl(activeUrl)) {
            found = activeUrl
            Log.d(TAG, "discoverPortalUrl matched activeSessionUrl=$found")
        }

        if (found == null) {
            val sessionPortal = WifiNotificationListener.getSessionCapturedPortal(this, fingerprint)
            if (sessionPortal != null && PortalNetworkHelper.isUsablePortalUrl(sessionPortal.first)) {
                found = sessionPortal.first
                activeDetectionType = sessionPortal.second
                Log.d(TAG, "discoverPortalUrl matched sessionCaptured=$found type=$activeDetectionType")
            }
        }

        if (found == null) {
            WifiNotificationListener.scanActiveNotificationsNow(notifyService = false)
            val afterScan = WifiNotificationListener.getSessionCapturedPortal(this, fingerprint)
            if (afterScan != null && PortalNetworkHelper.isUsablePortalUrl(afterScan.first)) {
                found = afterScan.first
                activeDetectionType = afterScan.second
                Log.d(TAG, "discoverPortalUrl matched after notification scan=$found type=$activeDetectionType")
            }
        }

        // 2. Check OS CaptivePortalData and LiveData for this Wi-Fi network (Android 11+ Detection A & Detection B)
        if (found == null && network != null) {
            val pendingType = activeDetectionType ?: prefs.getString("pending_detection_type", null)
            val preferVenue = pendingType == WifiNotificationListener.TYPE_VIEW_WEBSITE
            val capUrl = PortalNetworkHelper.getCaptivePortalUrl(manager, network, preferVenue)
            if (PortalNetworkHelper.isUsablePortalUrl(capUrl)) {
                found = capUrl
                Log.d(TAG, "discoverPortalUrl matched CaptivePortalData=$found")
            }
        }

        if (found == null) {
            val liveUrl = NetworkStatusManager.detectedPortalUrl.value
            if (PortalNetworkHelper.isUsablePortalUrl(liveUrl)) {
                found = liveUrl
                if (activeDetectionType.isNullOrBlank()) {
                    activeDetectionType = NetworkStatusManager.latestDetectionType.value
                }
                Log.d(TAG, "discoverPortalUrl matched NetworkStatusManager=$found")
            }
        }

        // 3. Probe Wi-Fi network directly for actual captive portal HTTP redirect / gateway fallback
        if (found == null && wifi != null) {
            val probedUrl = PortalNetworkHelper.probeCaptivePortalUrl(manager, wifi, gatewayIp)
            if (PortalNetworkHelper.isUsablePortalUrl(probedUrl)) {
                found = probedUrl
                if (activeDetectionType.isNullOrBlank()) {
                    activeDetectionType = WifiNotificationListener.TYPE_PORTAL_LOGIN
                }
                Log.i(TAG, "discoverPortalUrl matched HTTP/gateway probe=$found")
            }
        }

        if (expectedSessionId != workflowSessionId) return@execute

        if (!found.isNullOrBlank() && PortalNetworkHelper.isUsablePortalUrl(found)) {
            activeSessionUrl = found
            val detType = activeDetectionType
                ?: prefs.getString("pending_detection_type", null)
                ?: WifiNotificationListener.TYPE_PORTAL_LOGIN
            WifiNotificationListener.markSessionCaptured(this, found, detType, fingerprint)
            NetworkStatusManager.updateDetectionType(detType, found)
            saveCapturedUrlForCurrentNetwork(found, gatewayIp)
        }

        runOnUiThread {
            if (isFinishing || isDestroyed || stage != Stage.LOGIN || expectedSessionId != workflowSessionId) {
                return@runOnUiThread
            }

            if (!ActivationManager.hasAccess(this)) {
                statusText("● ACTIVATION EXPIRED", red)
                updateActivationStatus()
                return@runOnUiThread
            }

            if (found.isNullOrBlank()) {
                Log.w(TAG, "No portal URL detected yet for session=$expectedSessionId (wifi=${wifi != null}, gw=$gatewayIp); retrying in 2s")
                updateNotificationAccessButton()
                if (!isNotificationAccessEnabled()) {
                    workflowStatus("WAITING FOR PORTAL (ENABLE NOTIF ACCESS)")
                } else {
                    workflowStatus("WAITING FOR PORTAL LINK...")
                }
                pushTerminalEvent("PORTAL: WAITING FOR LINK", cyan, allowPortalWord = true)
                handler.removeCallbacks(portalDiscoveryRetryRunnable)
                handler.postDelayed(portalDiscoveryRetryRunnable, 2000L)
                return@runOnUiThread
            }

            val boundNet = PortalNetworkHelper.bindToWifiNetwork(manager, preservedWifiNetwork ?: portalNetwork)
            if (boundNet != null) {
                preservedWifiNetwork = boundNet
                portalNetwork = boundNet
            }

            stepNotificationUrlDetected = true
            stepOriginalPortalOpened = false
            webViewPageProgress = 0
            portalLoadRetries = 0
            portalUrl = found

            workflowStatus("ORIGINAL PORTAL URL DETECTED")
            pushTerminalEvent("PORTAL LOADING...", cyan, allowPortalWord = true)
            Log.i(TAG, "Loading detected portalUrl=$portalUrl (session=$expectedSessionId)")

            handler.removeCallbacks(portalLoadWatchdogRunnable)
            handler.postDelayed(portalLoadWatchdogRunnable, PORTAL_LOAD_WATCHDOG_MS)
            webView.stopLoading()
            webView.loadUrl(portalUrl)
        }
    }
}

private fun tryAutoLogin() {
    if (stage != Stage.LOGIN || loginSubmitted || isFinishing || isDestroyed) return
    if (!ActivationManager.hasAccess(this)) return

    handler.removeCallbacks(autoLoginRetryRunnable)
    handler.removeCallbacks(portalLoadWatchdogRunnable)
    autoLoginAttempts++

    var credentials = readCredentials()
    if (::userInput.isInitialized && ::passwordInput.isInitialized) {
        val typedUser = userInput.text.toString().trim()
        val typedPass = passwordInput.text.toString()
        if (typedUser.isNotBlank() && typedPass.isNotBlank()) {
            if (credentials == null || credentials.first != typedUser || credentials.second != typedPass) {
                saveCredentials(typedUser, typedPass)
            }
            credentials = Pair(typedUser, typedPass)
        }
    }
    val hasCredentials = credentials != null
    val user = if (credentials != null) {
        Base64.encodeToString(
            credentials.first.toByteArray(StandardCharsets.UTF_8),
            Base64.NO_WRAP
        )
    } else {
        ""
    }
    val pass = if (credentials != null) {
        Base64.encodeToString(
            credentials.second.toByteArray(StandardCharsets.UTF_8),
            Base64.NO_WRAP
        )
    } else {
        ""
    }

    val script = PortalJsScripts.buildAutoLoginScript(
        encodedUser = user,
        encodedPass = pass,
        hasCredentials = hasCredentials,
        allowClickNav = autoLoginLinkClicks < 3
    )

    val expectedSession = workflowSessionId
    webView.evaluateJavascript(script) { result ->
        if (stage != Stage.LOGIN || loginSubmitted || expectedSession != workflowSessionId || isFinishing || isDestroyed) {
            return@evaluateJavascript
        }
        Log.d(TAG, "tryAutoLogin#$autoLoginAttempts jsResult=$result")

        when {
            result?.contains("PAGE_LOADING") == true -> {
                pageLoadingWaitCount++
                if (pageLoadingWaitCount < 35) {
                    autoLoginAttempts = (autoLoginAttempts - 1).coerceAtLeast(0)
                    workflowStatus("PORTAL PAGE LOADING...")
                    pushTerminalEvent("PORTAL LOADING...", cyan, allowPortalWord = true)
                    handler.postDelayed(autoLoginRetryRunnable, 300)
                } else {
                    Log.w(TAG, "Portal stuck in readyState=loading after $pageLoadingWaitCount checks")
                    stage = Stage.IDLE
                    statusText("● PORTAL LOAD TIMEOUT", red)
                    pushTerminalEvent("PORTAL: LOAD TIMEOUT", red, allowPortalWord = true)
                }
            }

            result?.contains("LOGIN_BUTTON_DISABLED") == true -> {
                if (autoLoginAttempts < 12) {
                    workflowStatus("WAITING FOR LOGIN BUTTON ENABLE...")
                    pushTerminalEvent("WAIT PROCESSING...", cyan, allowPortalWord = false)
                    handler.postDelayed(autoLoginRetryRunnable, 400)
                } else {
                    Log.w(TAG, "Login submit button remained disabled")
                    stage = Stage.IDLE
                    statusText("● LOGIN BUTTON DISABLED", red)
                    pushTerminalEvent("PORTAL: ACTION TIMEOUT", red, allowPortalWord = true)
                }
            }

            result?.contains("SUBMITTED") == true -> {
                loginSubmitted = true
                stage = Stage.CHECK_LOGIN
                loginVerifyAttempts = 0
                workflowStatus("LOGIN SUBMITTED — VERIFYING...")
                pushTerminalEvent("WAIT PROCESSING...", cyan, allowPortalWord = false)
                handler.removeCallbacks(checkLoginRunnable)
                handler.postDelayed(checkLoginRunnable, 700)
            }

            result?.contains("ALREADY_LOGGED_IN") == true -> {
                loginSubmitted = true
                stepLoginCompleted = true
                stage = Stage.DETECT_LOGOUT
                logoutDetectAttempts = 0
                logoutDetectRunning = false
                workflowStatus("PORTAL LOGGED IN — INSPECTING LOGOUT...")
                pushTerminalEvent("WAIT PROCESSING...", cyan, allowPortalWord = false)
                detectLogoutControl()
            }

            result?.contains("CREDENTIALS_REQUIRED") == true -> {
                workflowStatus("PORTAL CREDENTIALS REQUIRED")
                pushTerminalEvent("PORTAL: INPUT REQUIRED", red, allowPortalWord = true)
                showCredentialDialog(resumeLoginAfterSave = true)
            }

            result?.contains("NAVIGATED") == true -> {
                autoLoginLinkClicks++
                pageLoadingWaitCount = 0
                workflowStatus("OPENING PORTAL LOGIN...")
                pushTerminalEvent("PORTAL LOADING...", cyan, allowPortalWord = true)
                handler.postDelayed(autoLoginRetryRunnable, 800)
            }

            result?.contains("FORM_NOT_FOUND") == true ||
            result?.contains("NO_SUBMIT_BUTTON") == true -> {
                if (autoLoginAttempts < 8) {
                    workflowStatus("INSPECTING PORTAL PAGE... $autoLoginAttempts/8")
                    pushTerminalEvent("PORTAL LOADING...", cyan, allowPortalWord = true)
                    handler.postDelayed(autoLoginRetryRunnable, 500)
                } else {
                    Log.w(TAG, "No login form after $autoLoginAttempts attempts ($result); checking if Logout control exists")
                    workflowStatus("CHECKING PORTAL STATUS / LOGOUT...")
                    pushTerminalEvent("WAIT PROCESSING...", cyan, allowPortalWord = false)
                    stage = Stage.DETECT_LOGOUT
                    logoutDetectAttempts = 0
                    logoutDetectRunning = false
                    detectLogoutControl()
                }
            }

            else -> {
                if (autoLoginAttempts < 10) {
                    workflowStatus("CHECKING PORTAL FORM...")
                    pushTerminalEvent("WAIT PROCESSING...", cyan, allowPortalWord = false)
                    handler.postDelayed(autoLoginRetryRunnable, 500)
                } else {
                    Log.w(TAG, "Portal form detection exhausted ($result)")
                    stage = Stage.IDLE
                    statusText("● PORTAL FORM NOT FOUND", red)
                    pushTerminalEvent("PORTAL: CONTROL MISSING", red, allowPortalWord = true)
                }
            }
        }
    }
}

private fun checkPortalLogin() {
    if (stage != Stage.CHECK_LOGIN || isFinishing || isDestroyed) return

    handler.removeCallbacks(checkLoginRunnable)
    loginVerifyAttempts++

    val expectedSession = workflowSessionId
    val script = PortalJsScripts.buildCheckLoginScript()

    webView.evaluateJavascript(script) { result ->
        if (stage != Stage.CHECK_LOGIN || expectedSession != workflowSessionId || isFinishing || isDestroyed) {
            return@evaluateJavascript
        }
        Log.d(TAG, "checkPortalLogin#$loginVerifyAttempts jsResult=$result")

        when {
            result?.contains("LOGIN_OK_") == true -> {
                stepLoginCompleted = true
                workflowStatus("PORTAL LOGIN VERIFIED — DETECTING LOGOUT")
                pushTerminalEvent("WAIT PROCESSING...", cyan, allowPortalWord = false)
                stage = Stage.DETECT_LOGOUT
                logoutDetectAttempts = 0
                logoutDetectRunning = false
                detectLogoutControl()
            }

            result?.contains("LOGIN_FAILED_ERROR") == true -> {
                Log.w(TAG, "Portal login rejected with explicit error banner")
                stage = Stage.IDLE
                statusText("● PORTAL LOGIN FAILED", red)
                pushTerminalEvent("PORTAL: AUTH REJECTED", red, allowPortalWord = true)
            }

            result?.contains("LOGIN_FORM_STILL_HERE") == true -> {
                if (loginVerifyAttempts < 15) {
                    workflowStatus("WAITING FOR LOGIN CONFIRMATION...")
                    pushTerminalEvent("WAIT PROCESSING...", cyan, allowPortalWord = false)
                    handler.postDelayed(checkLoginRunnable, 700)
                } else {
                    Log.w(TAG, "Portal verification timed out with login form still present")
                    stage = Stage.IDLE
                    statusText("● PORTAL VERIFICATION FAILED — CHECK DETAILS", red)
                    pushTerminalEvent("PORTAL: VERIFY TIMEOUT", red, allowPortalWord = true)
                }
            }

            else -> {
                if (loginVerifyAttempts < 16) {
                    handler.postDelayed(checkLoginRunnable, 650)
                } else {
                    Log.w(TAG, "Portal login verification did not confirm authenticated state ($result)")
                    stage = Stage.IDLE
                    statusText("● PORTAL VERIFICATION TIMEOUT", red)
                    pushTerminalEvent("PORTAL: VERIFY TIMEOUT", red, allowPortalWord = true)
                }
            }
        }
    }
}

private fun parseJsJsonObject(raw: String?): JSONObject? {
    if (raw.isNullOrBlank() || raw == "null") return null
    return try {
        val trimmed = raw.trim()
        if (trimmed.startsWith("\"")) {
            val unescaped = org.json.JSONTokener(trimmed).nextValue() as? String ?: return null
            JSONObject(unescaped)
        } else {
            JSONObject(trimmed)
        }
    } catch (_: Exception) {
        null
    }
}

private fun detectLogoutControl() {
    if (stage != Stage.DETECT_LOGOUT || logoutDetectRunning || isFinishing || isDestroyed) return

    handler.removeCallbacks(detectLogoutRunnable)
    logoutDetectRunning = true
    logoutDetectAttempts++

    workflowStatus("DETECTING PORTAL LOGOUT... $logoutDetectAttempts/60")
    pushTerminalEvent("WAIT PROCESSING...", cyan, allowPortalWord = false)

    val script = PortalJsScripts.buildDetectLogoutScript()

    webView.evaluateJavascript(script) { result ->
        logoutDetectRunning = false
        if (stage != Stage.DETECT_LOGOUT || isFinishing || isDestroyed) {
            return@evaluateJavascript
        }

        val json = parseJsJsonObject(result)
        val found = json?.optBoolean("found", false) == true
        val reason = json?.optString("reason", "")
        val controlObj = json?.optJSONObject("control")

        if (found && controlObj != null) {
            val control = DetectedLogoutControl(
                pageUrl = controlObj.optString("pageUrl", portalUrl),
                tagName = controlObj.optString("tagName", ""),
                id = controlObj.optString("id", ""),
                name = controlObj.optString("name", ""),
                href = controlObj.optString("href", ""),
                text = controlObj.optString("text", ""),
                title = controlObj.optString("title", ""),
                ariaLabel = controlObj.optString("ariaLabel", ""),
                onclick = controlObj.optString("onclick", ""),
                selector = controlObj.optString("selector", ""),
                detectedAt = System.currentTimeMillis()
            )
            stepLoginCompleted = true
            stepLogoutControlDetected = true
            detectedLogoutControl = control
            persistDetectedLogoutControl(control)

            // Do NOT click Logout yet. Release temporary process binding so Thunder VPN
            // can establish cleanly while keeping preservedWifiNetwork for the Logout step.
            connectivityManager?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }

            openThunderVpn()
        } else if (reason == "PAGE_LOADING" && logoutDetectAttempts < 60) {
            handler.postDelayed(detectLogoutRunnable, 300)
        } else if (logoutDetectAttempts < 60) {
            handler.postDelayed(detectLogoutRunnable, 900)
        } else {
            detectedLogoutControl = null
            clearPersistedLogoutControl()
            connectivityManager?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }
            stage = Stage.IDLE
            statusText("● PORTAL CONTROL NOT FOUND", red)
        }
    }
}

private fun startVpnFallbackTimerIfNeeded() {
    var startedNow = false
    synchronized(logoutStateLock) {
        if (vpnFallbackDeadlineElapsedMs == 0L) {
            val nowElapsed = SystemClock.elapsedRealtime()
            vpnFallbackDeadlineElapsedMs = VpnAutomationBridge.startFallbackWindowIfNeeded(
                sessionId = workflowSessionId,
                timeoutMs = VPN_LOGOUT_FALLBACK_TIMEOUT_MS,
                nowElapsedMs = nowElapsed
            )
            logoutFallbackTriggered = false
            normalVpnLogoutStarted = false
            logoutStartedWhileBackgrounded = false
            persistVpnFallbackPrefs()
            startedNow = true
        }
    }
    if (!logoutFallbackTriggered && !normalVpnLogoutStarted) {
        notifyMonitorServiceFallbackWatch(true)
        scheduleVpnFallbackTimeoutCheck()
    }
    if (startedNow) {
        Log.i(TAG, "Started 120s VPN logout fallback timer session=$workflowSessionId deadlineElapsed=$vpnFallbackDeadlineElapsedMs")
        workflowStatus("AUTO LOGOUT FALLBACK: 120s")
        pushTerminalEvent("FALLBACK TIMER: 120s", cyan, allowPortalWord = false)
    }
}

private fun hasVpnFallbackDeadlineExpired(nowElapsedMs: Long = SystemClock.elapsedRealtime()): Boolean {
    return vpnFallbackDeadlineElapsedMs > 0L && nowElapsedMs >= vpnFallbackDeadlineElapsedMs
}

private fun remainingVpnFallbackMs(nowElapsedMs: Long = SystemClock.elapsedRealtime()): Long {
    if (vpnFallbackDeadlineElapsedMs <= 0L) return 0L
    return (vpnFallbackDeadlineElapsedMs - nowElapsedMs).coerceAtLeast(0L)
}

private fun scheduleVpnFallbackTimeoutCheck() {
    handler.removeCallbacks(vpnFallbackTimeoutRunnable)
    if (vpnFallbackDeadlineElapsedMs <= 0L ||
        logoutFallbackTriggered ||
        normalVpnLogoutStarted ||
        stepLogoutVerified ||
        isFinishing ||
        isDestroyed
    ) {
        return
    }
    if (stage != Stage.WAIT_VPN && !(stage == Stage.LOGOUT && vpnReturnDelayPending)) {
        return
    }
    val remainingMs = remainingVpnFallbackMs()
    handler.postDelayed(vpnFallbackTimeoutRunnable, remainingMs)
}

private fun persistVpnFallbackPrefs() {
    try {
        getSharedPreferences(WifiNotificationListener.PREFS, Context.MODE_PRIVATE)
            .edit()
            .putLong("vpn_fallback_session_id", workflowSessionId)
            .putLong("vpn_fallback_deadline_elapsed", vpnFallbackDeadlineElapsedMs)
            .putBoolean("vpn_fallback_triggered", logoutFallbackTriggered)
            .putBoolean("vpn_normal_logout_started", normalVpnLogoutStarted)
            .putString("vpn_fallback_portal_url", portalUrl)
            .apply()
    } catch (_: Exception) {
    }
}

private fun clearVpnFallbackPrefs() {
    try {
        getSharedPreferences(WifiNotificationListener.PREFS, Context.MODE_PRIVATE)
            .edit()
            .remove("vpn_fallback_session_id")
            .remove("vpn_fallback_deadline_elapsed")
            .remove("vpn_fallback_triggered")
            .remove("vpn_normal_logout_started")
            .remove("vpn_fallback_portal_url")
            .apply()
    } catch (_: Exception) {
    }
}

private fun restorePersistedVpnFallbackStateIfNeeded() {
    try {
        if (vpnFallbackDeadlineElapsedMs > 0L || stepLogoutVerified || netWorkingVerified) return
        val prefs = getSharedPreferences(WifiNotificationListener.PREFS, Context.MODE_PRIVATE)
        val savedSession = prefs.getLong("vpn_fallback_session_id", 0L)
        val savedDeadline = prefs.getLong("vpn_fallback_deadline_elapsed", 0L)
        val savedFallback = prefs.getBoolean("vpn_fallback_triggered", false)
        val savedNormal = prefs.getBoolean("vpn_normal_logout_started", false)
        val savedPortalUrl = prefs.getString("vpn_fallback_portal_url", null).orEmpty()
        val nowElapsed = SystemClock.elapsedRealtime()
        if (savedSession <= 0L || savedDeadline <= 0L || detectedLogoutControl == null) return
        // Ignore stale state from a previous device boot where elapsedRealtime would be far behind.
        if (savedDeadline - nowElapsed > VPN_LOGOUT_FALLBACK_TIMEOUT_MS * 2L) return

        synchronized(logoutStateLock) {
            if (workflowSessionId == 0L) {
                workflowSessionId = savedSession
            }
            if (portalUrl.isBlank() && savedPortalUrl.isNotBlank()) {
                portalUrl = savedPortalUrl
            }
            vpnFallbackDeadlineElapsedMs = savedDeadline
            logoutFallbackTriggered = savedFallback
            normalVpnLogoutStarted = savedNormal
            if (stage == Stage.IDLE) {
                stepLoginCompleted = true
                stepLogoutControlDetected = true
                stage = if (savedFallback || savedNormal) Stage.LOGOUT else Stage.WAIT_VPN
            }
            VpnAutomationBridge.restoreFallbackWindow(
                sessionId = workflowSessionId,
                deadlineElapsedMs = vpnFallbackDeadlineElapsedMs,
                fallbackTriggered = logoutFallbackTriggered,
                normalVpnStarted = normalVpnLogoutStarted
            )
        }
    } catch (_: Exception) {
    }
}

private fun cancelVpnFallbackTimer() {
    synchronized(logoutStateLock) {
        handler.removeCallbacks(vpnFallbackTimeoutRunnable)
        handler.removeCallbacks(fallbackBackgroundLogoutRunnable)
        notifyMonitorServiceFallbackWatch(false)
        clearVpnFallbackPrefs()
    }
}

private fun resetVpnFallbackState() {
    synchronized(logoutStateLock) {
        handler.removeCallbacks(vpnFallbackTimeoutRunnable)
        handler.removeCallbacks(fallbackBackgroundLogoutRunnable)
        vpnFallbackDeadlineElapsedMs = 0L
        logoutFallbackTriggered = false
        normalVpnLogoutStarted = false
        logoutStartedWhileBackgrounded = false
        lastLogoutPageReloadTarget = null
        VpnAutomationBridge.resetFallbackState()
        clearVpnFallbackPrefs()
        notifyMonitorServiceFallbackWatch(false)
    }
}

private fun notifyMonitorServiceFallbackWatch(start: Boolean) {
    try {
        val svcIntent = Intent(this, PortalMonitorService::class.java).apply {
            action = if (start) {
                PortalMonitorService.ACTION_START_VPN_FALLBACK_WATCH
            } else {
                PortalMonitorService.ACTION_CANCEL_VPN_FALLBACK_WATCH
            }
        }
        startService(svcIntent)
    } catch (_: Exception) {
    }
}

private fun bringAppToForegroundForFallback() {
    try {
        VpnAutoConnectService.requestReturnForFallbackTimeout(this)
    } catch (_: Exception) {
    }
    try {
        val returnIntent = Intent(this, MainActivity::class.java).apply {
            action = VpnAutomationBridge.ACTION_RETURN_FROM_VPN_TIMEOUT
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        startActivity(returnIntent)
    } catch (_: Exception) {
    }
}

private fun checkAndTriggerVpnFallbackTimeout() {
    if (isFinishing || isDestroyed) return
    if (stepLogoutVerified || netWorkingVerified || stage == Stage.FINISHED || stage == Stage.IDLE) return
    if (logoutFallbackTriggered || normalVpnLogoutStarted) return
    if (!hasVpnFallbackDeadlineExpired()) {
        scheduleVpnFallbackTimeoutCheck()
        return
    }
    if (isVpnConnected() && stage == Stage.WAIT_VPN && isActivityInForeground) {
        proceedToLogoutAfterVpnConfirmed()
        return
    }
    triggerVpnTimeoutLogoutFallback()
}

private fun triggerVpnTimeoutLogoutFallback() {
    val claimed = synchronized(logoutStateLock) {
        if (logoutFallbackTriggered ||
            normalVpnLogoutStarted ||
            stepLogoutVerified ||
            netWorkingVerified ||
            stage == Stage.FINISHED ||
            stage == Stage.IDLE
        ) {
            false
        } else if (!VpnAutomationBridge.tryClaimFallbackTrigger()) {
            false
        } else {
            logoutFallbackTriggered = true
            true
        }
    }
    if (!claimed) return

    Log.w(TAG, "120s VPN timeout expired; triggering automatic Portal Logout fallback over Wi-Fi")
    vpnReturnDelayPending = false
    handler.removeCallbacks(vpnWaitPollRunnable)
    handler.removeCallbacks(vpnFallbackTimeoutRunnable)
    handler.removeCallbacks(vpnReturnLogoutDelayRunnable)
    handler.removeCallbacks(logoutRetryRunnable)
    handler.removeCallbacks(verifyLogoutRunnable)
    handler.removeCallbacks(fallbackBackgroundLogoutRunnable)
    VpnAutomationBridge.disarm()
    notifyMonitorServiceFallbackWatch(false)
    PortalMonitorService.cancelVpnReturnNotification(this)
    persistVpnFallbackPrefs()

    try {
        vpnDialog?.dismiss()
        vpnDialog = null
        vpnDialogShown = false
    } catch (_: Exception) {
    }

    if (!isActivityInForeground) {
        bringAppToForegroundForFallback()
    }

    val cm = connectivityManager
        ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).also {
            connectivityManager = it
        }
    val boundWifi = PortalNetworkHelper.bindToWifiNetwork(cm, preservedWifiNetwork ?: portalNetwork)
    if (boundWifi != null) {
        preservedWifiNetwork = boundWifi
        portalNetwork = boundWifi
    }

    stage = Stage.LOGOUT
    logoutSearchAttempts = 0
    logoutSearchStartedAt = SystemClock.elapsedRealtime()
    lastLogoutPageReloadAt = 0L
    lastLogoutPageReloadTarget = null
    logoutSearchRunning = false
    logoutVerifyRunning = false
    awaitingLogoutPageReload = false
    updateInternetStatus()

    workflowStatus("2-MINUTE TIMEOUT — STARTING PORTAL LOGOUT")
    pushTerminalEvent("2-MINUTE TIMEOUT — NEXT STEP", cyan, allowPortalWord = false)

    if (isActivityInForeground) {
        clickPortalLogout()
    } else {
        handler.postDelayed(fallbackBackgroundLogoutRunnable, 450L)
    }
}

private fun openThunderVpn() {
    if (!checkActivationBeforeAction()) return

    val cm = connectivityManager
        ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).also {
            connectivityManager = it
        }
    PortalNetworkHelper.clearProcessNetworkBinding(cm)

    if (detectedLogoutControl == null) {
        Log.w(TAG, "openThunderVpn aborted: detectedLogoutControl is null")
        statusText("● PORTAL CONTROL NOT DETECTED", red)
        return
    }

    synchronized(logoutStateLock) {
        if (logoutFallbackTriggered || VpnAutomationBridge.isLogoutFallbackTriggered()) {
            Log.w(TAG, "openThunderVpn skipped: 120s fallback already triggered")
            logoutFallbackTriggered = true
            stage = Stage.LOGOUT
            clickPortalLogout()
            return
        }
        if (normalVpnLogoutStarted) {
            Log.d(TAG, "openThunderVpn skipped: normal VPN logout already started")
            return
        }
    }

    stage = Stage.WAIT_VPN
    startVpnFallbackTimerIfNeeded()

    if (hasVpnFallbackDeadlineExpired()) {
        checkAndTriggerVpnFallbackTimeout()
        return
    }

    vpnConnectedConfirmed = isVpnConnected()

    if (vpnConnectedConfirmed && isActivityInForeground) {
        proceedToLogoutAfterVpnConfirmed()
        return
    }

    handler.removeCallbacks(vpnWaitPollRunnable)
    if (vpnOpened) {
        VpnAutomationBridge.arm(60_000L)
        workflowStatus("VPN CONNECTION PENDING")
        handler.postDelayed(vpnWaitPollRunnable, 1200L)
        checkVpnStatus()
        return
    }

    vpnOpened = true
    vpnOpenedAtMs = SystemClock.elapsedRealtime()
    VpnAutomationBridge.arm(60_000L)

    val launch = packageManager.getLaunchIntentForPackage(VPN_PACKAGE)

    if (launch == null) {
        VpnAutomationBridge.disarm()
        Log.e(TAG, "Thunder VPN package ($VPN_PACKAGE) not installed")
        statusText("● THUNDER VPN NOT INSTALLED", red)
        workflowStatus("VPN FAILED — WAITING FOR AUTO LOGOUT")
        pushTerminalEvent("VPN FAILED — WAITING FOR FALLBACK", red, allowPortalWord = false)
        handler.postDelayed(vpnWaitPollRunnable, 1200L)
        showVpnDialog()
        return
    }

    try {
        Log.i(TAG, "Launching Thunder VPN ($VPN_PACKAGE)")
        workflowStatus("VPN CONNECTION PENDING")
        pushTerminalEvent("VPN CONNECTION PENDING", cyan, allowPortalWord = false)
        pushTerminalEvent("INTERNET NEXT PROCESS RUNNING", cyan, allowPortalWord = false)
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(launch)
        handler.postDelayed(vpnWaitPollRunnable, 1200L)
    } catch (e: Exception) {
        VpnAutomationBridge.disarm()
        Log.e(TAG, "Failed to launch Thunder VPN", e)
        statusText("● VPN OPEN FAILED", red)
        workflowStatus("VPN FAILED — WAITING FOR AUTO LOGOUT")
        pushTerminalEvent("VPN: LAUNCH FAILED", red, allowPortalWord = false)
        handler.postDelayed(vpnWaitPollRunnable, 1200L)
        showVpnDialog()
    }
}

private fun isVpnConnected(): Boolean {
    val manager = connectivityManager
        ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).also {
            connectivityManager = it
        }
    return PortalNetworkHelper.isVpnConnected(manager)
}

private fun onVpnStateChanged(connected: Boolean) {
    vpnConnectedConfirmed = connected
    syncTerminalVpnState(connected)
    Log.d(TAG, "onVpnStateChanged(connected=$connected, stage=$stage, foreground=$isActivityInForeground, fallback=$logoutFallbackTriggered)")

    if (::ipDetails.isInitialized) {
        updateVpnLine(connected)
    }

    if (connected) {
        if (logoutFallbackTriggered || VpnAutomationBridge.isLogoutFallbackTriggered()) {
            Log.i(TAG, "Ignoring late VPN connection for Logout because 120s fallback already triggered")
            if (stage == Stage.IDLE || stage == Stage.FINISHED || stage == Stage.CHECK_INTERNET) {
                updateInternetStatus()
                refreshIpLocationIfNeeded()
            }
            return
        }

        handler.removeCallbacks(vpnWaitPollRunnable)
        try {
            vpnDialog?.dismiss()
            vpnDialog = null
            vpnDialogShown = false
        } catch (_: Exception) {
        }

        if (stage == Stage.WAIT_VPN) {
            if (isActivityInForeground) {
                VpnAutomationBridge.disarm()
                PortalMonitorService.cancelVpnReturnNotification(this)
                proceedToLogoutAfterVpnConfirmed()
            } else if (hasVpnFallbackDeadlineExpired()) {
                triggerVpnTimeoutLogoutFallback()
            } else {
                VpnAutoConnectService.requestReturnToUltraLoader(this)
            }
        } else if (stage == Stage.IDLE || stage == Stage.FINISHED || stage == Stage.CHECK_INTERNET) {
            updateInternetStatus()
            refreshIpLocationIfNeeded()
        }
    } else {
        if (logoutFallbackTriggered ||
            stepLogoutVerified ||
            stage == Stage.WAIT_SECOND_LOGIN ||
            stage == Stage.CHECK_INTERNET ||
            stage == Stage.FINISHED
        ) {
            updateInternetStatus()
            return
        }

        if (stage == Stage.WAIT_VPN ||
            stage == Stage.LOGOUT ||
            stage == Stage.VERIFY_LOGOUT
        ) {
            if (hasVpnFallbackDeadlineExpired()) {
                triggerVpnTimeoutLogoutFallback()
                return
            }

            synchronized(logoutStateLock) {
                normalVpnLogoutStarted = false
                VpnAutomationBridge.releaseNormalVpnLogoutClaim()
                persistVpnFallbackPrefs()
            }
            vpnReturnDelayPending = false
            handler.removeCallbacks(vpnReturnLogoutDelayRunnable)
            handler.removeCallbacks(logoutRetryRunnable)
            handler.removeCallbacks(verifyLogoutRunnable)
            handler.removeCallbacks(vpnWaitPollRunnable)
            logoutSearchRunning = false
            logoutVerifyRunning = false
            awaitingLogoutPageReload = false
            connectivityManager?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }
            stage = Stage.WAIT_VPN
            if (isVpnAutoConnectEnabled()) {
                VpnAutomationBridge.arm(60_000L)
            } else {
                VpnAutomationBridge.disarm()
            }
            if (vpnFallbackDeadlineElapsedMs > 0L) {
                notifyMonitorServiceFallbackWatch(true)
                scheduleVpnFallbackTimeoutCheck()
            }
            workflowStatus("VPN FAILED — WAITING FOR AUTO LOGOUT")
            handler.postDelayed(vpnWaitPollRunnable, 1200L)
            if (isActivityInForeground && !isVpnAutoConnectEnabled()) {
                showVpnDialog()
            }
        } else {
            updateInternetStatus()
        }
    }
}

private fun proceedToLogoutAfterVpnConfirmed() {
    if (stage != Stage.WAIT_VPN || !isActivityInForeground || isFinishing || isDestroyed) return
    if (!isVpnConnected()) return

    val claimed = synchronized(logoutStateLock) {
        if (logoutFallbackTriggered ||
            normalVpnLogoutStarted ||
            vpnReturnDelayPending ||
            VpnAutomationBridge.isLogoutFallbackTriggered() ||
            !VpnAutomationBridge.tryClaimNormalVpnLogout()
        ) {
            false
        } else {
            normalVpnLogoutStarted = true
            persistVpnFallbackPrefs()
            true
        }
    }
    if (!claimed) {
        Log.d(TAG, "proceedToLogoutAfterVpnConfirmed ignored: fallback=$logoutFallbackTriggered normal=$normalVpnLogoutStarted")
        return
    }

    syncTerminalVpnState(true)
    stepVpnConnectedConfirmed = true
    handler.removeCallbacks(vpnWaitPollRunnable)
    handler.removeCallbacks(vpnFallbackTimeoutRunnable)
    notifyMonitorServiceFallbackWatch(false)
    VpnAutomationBridge.disarm()
    PortalMonitorService.cancelVpnReturnNotification(this)

    try {
        vpnDialog?.dismiss()
        vpnDialog = null
        vpnDialogShown = false
    } catch (_: Exception) {
    }

    stage = Stage.LOGOUT
    logoutSearchAttempts = 0
    logoutSearchStartedAt = 0L
    lastLogoutPageReloadAt = 0L
    lastLogoutPageReloadTarget = null
    logoutSearchRunning = false
    awaitingLogoutPageReload = false
    vpnReturnDelayPending = true
    updateInternetStatus()

    // Mandatory exact 3-second delay after returning to Ultra Loader's existing WebView.
    Log.i(TAG, "OS VPN confirmed; waiting exact ${VPN_RETURN_LOGOUT_DELAY_MS}ms before clicking Portal Logout")
    workflowStatus("VPN CONNECTED")
    pushTerminalEvent("VPN CONNECTED — NOW NEXT STEP RUNNING", green, allowPortalWord = false)
    pushTerminalEvent("WAIT PROCESSING...", cyan, allowPortalWord = false)
    handler.removeCallbacks(vpnReturnLogoutDelayRunnable)
    handler.postDelayed(vpnReturnLogoutDelayRunnable, VPN_RETURN_LOGOUT_DELAY_MS)
}

private fun checkVpnStatus() {
    val connected = isVpnConnected()
    vpnConnectedConfirmed = connected

    if (::ipDetails.isInitialized) {
        updateVpnLine(connected)
    }

    if (logoutFallbackTriggered || VpnAutomationBridge.isLogoutFallbackTriggered()) {
        logoutFallbackTriggered = true
        if (stage == Stage.WAIT_VPN) {
            stage = Stage.LOGOUT
            clickPortalLogout()
        }
        return
    }

    if (stage == Stage.WAIT_VPN && !connected && hasVpnFallbackDeadlineExpired()) {
        checkAndTriggerVpnFallbackTimeout()
        return
    }

    if (connected) {
        handler.removeCallbacks(vpnWaitPollRunnable)
        try {
            vpnDialog?.dismiss()
            vpnDialog = null
            vpnDialogShown = false
        } catch (_: Exception) {
        }

        if (stage == Stage.WAIT_VPN) {
            if (isActivityInForeground) {
                proceedToLogoutAfterVpnConfirmed()
            } else if (!normalVpnLogoutStarted) {
                VpnAutoConnectService.requestReturnToUltraLoader(this)
            }
        } else {
            updateInternetStatus()
            refreshIpLocationIfNeeded()
        }
    } else if (stage == Stage.WAIT_VPN) {
        workflowStatus("VPN CONNECTION PENDING")
        handler.removeCallbacks(vpnWaitPollRunnable)
        handler.postDelayed(vpnWaitPollRunnable, 1200L)
        val waitedMs = if (vpnOpenedAtMs > 0L) SystemClock.elapsedRealtime() - vpnOpenedAtMs else 0L
        if (isActivityInForeground && !hasVpnFallbackDeadlineExpired() && (!isVpnAutoConnectEnabled() || waitedMs >= 25_000L)) {
            showVpnDialog()
        }
    }
}

private fun updateVpnLine(connected: Boolean) {
    if (!::ipDetails.isInitialized) return

    val lines = ipDetails.text.toString().lines().toMutableList()

    if (lines.size >= 5) {
        lines[4] =
            "VPN: ${if (connected) "CONNECTED" else "DISCONNECTED"}"
        ipDetails.text = lines.joinToString("\n")
    }
}

private fun showVpnDialog() {
    if (logoutFallbackTriggered || hasVpnFallbackDeadlineExpired()) return
    if (vpnDialogShown || !isActivityInForeground || isFinishing || isDestroyed) return

    vpnDialogShown = true
    val autoEnabled = isVpnAutoConnectEnabled()

    val builder = AlertDialog.Builder(this)
        .setTitle("THUNDER VPN")
        .setMessage(
            if (autoEnabled) {
                "Waiting for Thunder VPN connection. Ultra Loader will continue automatically once connected."
            } else {
                "Connect Thunder VPN so Ultra Loader can continue Portal Logout automatically."
            }
        )
        .setPositiveButton("CHECK / CONTINUE") { _, _ ->
            vpnDialog = null
            vpnDialogShown = false
            if (logoutFallbackTriggered || hasVpnFallbackDeadlineExpired()) {
                checkAndTriggerVpnFallbackTimeout()
            } else if (isVpnConnected()) {
                if (stage == Stage.WAIT_VPN && isActivityInForeground) {
                    proceedToLogoutAfterVpnConfirmed()
                }
            } else {
                toast("Connect Thunder VPN first")
                showVpnDialog()
            }
        }
        .setNeutralButton("OPEN VPN") { _, _ ->
            vpnDialog = null
            vpnDialogShown = false
            vpnOpened = false
            openThunderVpn()
        }

    if (!autoEnabled) {
        builder.setNegativeButton("ENABLE AUTO VPN") { _, _ ->
            vpnDialog = null
            vpnDialogShown = false
            openVpnAutoConnectSettings()
        }
    } else {
        builder.setNegativeButton("LATER") { _, _ ->
            vpnDialog = null
            vpnDialogShown = false
        }
    }

    val dialog = builder.create()
    vpnDialog = dialog
    dialog.show()
}

private fun scheduleLogoutRetryAfterNetworkError() {
    if ((stage != Stage.LOGOUT && stage != Stage.VERIFY_LOGOUT) || secondLoginTimerRunning || stepLogoutVerified) return
    if (!logoutFallbackTriggered && !isVpnConnected()) {
        onVpnStateChanged(false)
        return
    }
    handler.removeCallbacks(verifyLogoutRunnable)
    handler.removeCallbacks(logoutRetryRunnable)
    handler.removeCallbacks(fallbackBackgroundLogoutRunnable)
    logoutVerifyRunning = false
    logoutSearchRunning = false
    stage = Stage.LOGOUT

    val now = SystemClock.elapsedRealtime()
    if (logoutSearchStartedAt == 0L) {
        logoutSearchStartedAt = now
    }
    val elapsedMs = now - logoutSearchStartedAt

    workflowStatus("PORTAL LOGOUT FAILED — RETRYING")
    pushTerminalEvent("NEXT STEP RETRYING...", red, allowPortalWord = false)

    if (elapsedMs < LOGOUT_SEARCH_TIMEOUT_MS) {
        val cm = connectivityManager
            ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).also {
                connectivityManager = it
            }
        val boundWifi = PortalNetworkHelper.bindToWifiNetwork(cm, preservedWifiNetwork ?: portalNetwork)
        if (boundWifi != null) {
            preservedWifiNetwork = boundWifi
            portalNetwork = boundWifi
        }
        val controlPage = detectedLogoutControl?.pageUrl?.takeIf { PortalNetworkHelper.isValidHttpUrl(it) }
        val basePortalPage = portalUrl.takeIf { PortalNetworkHelper.isValidHttpUrl(it) }
        val targetPage = if (
            controlPage != null &&
            basePortalPage != null &&
            controlPage != basePortalPage &&
            lastLogoutPageReloadTarget == controlPage
        ) {
            basePortalPage
        } else {
            controlPage ?: basePortalPage ?: portalUrl
        }
        if (::webView.isInitialized &&
            PortalNetworkHelper.isValidHttpUrl(targetPage) &&
            now - lastLogoutPageReloadAt >= 4000L
        ) {
            lastLogoutPageReloadAt = now
            lastLogoutPageReloadTarget = targetPage
            awaitingLogoutPageReload = true
            Log.d(TAG, "Reloading portal over bound Wi-Fi for Logout retry (${elapsedMs}ms/${LOGOUT_SEARCH_TIMEOUT_MS}ms): $targetPage")
            webView.loadUrl(targetPage)
        } else {
            handler.postDelayed(logoutRetryRunnable, 1200L)
        }
    } else {
        Log.e(TAG, "Portal Logout timed out after network error (${elapsedMs}ms)")
        connectivityManager?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }
        stage = Stage.IDLE
        statusText("● PORTAL RESET FAILED OVER WIFI", red)
    }
}

private fun clickPortalLogout() {
    if (stage != Stage.LOGOUT || secondLoginTimerRunning || logoutSearchRunning || stepLogoutVerified || isFinishing || isDestroyed) return

    if (!logoutFallbackTriggered && !isVpnConnected()) {
        onVpnStateChanged(false)
        return
    }

    val now = SystemClock.elapsedRealtime()
    if (logoutSearchStartedAt == 0L) {
        logoutSearchStartedAt = now
    }
    val elapsedMs = now - logoutSearchStartedAt
    if (elapsedMs >= LOGOUT_SEARCH_TIMEOUT_MS) {
        Log.e(TAG, "Portal Logout control search timed out after ${elapsedMs}ms")
        connectivityManager?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }
        stage = Stage.IDLE
        statusText("● PORTAL ACTION NOT FOUND", red)
        return
    }

    handler.removeCallbacks(logoutRetryRunnable)
    handler.removeCallbacks(fallbackBackgroundLogoutRunnable)
    logoutSearchRunning = true
    logoutSearchAttempts++

    workflowStatus(
        if (logoutFallbackTriggered) {
            "FALLBACK LOGOUT IN PROGRESS (${elapsedMs / 1000L}s/60s)"
        } else {
            "CLICKING PORTAL LOGOUT... (${elapsedMs / 1000L}s/60s)"
        }
    )
    pushTerminalEvent("WAIT PROCESSING...", cyan, allowPortalWord = false)

    val cm = connectivityManager
        ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).also {
            connectivityManager = it
        }

    // Route portal Logout directly over the preserved Wi-Fi network, never the VPN tunnel.
    val boundWifi = PortalNetworkHelper.bindToWifiNetwork(cm, preservedWifiNetwork ?: portalNetwork)
    if (boundWifi != null) {
        preservedWifiNetwork = boundWifi
        portalNetwork = boundWifi
    }

    val expectedSession = workflowSessionId
    val script = PortalJsScripts.buildClickLogoutScript(detectedLogoutControl)

    webView.evaluateJavascript(script) { result ->
        logoutSearchRunning = false
        logoutStartedWhileBackgrounded = false

        if (stage != Stage.LOGOUT || expectedSession != workflowSessionId || stepLogoutVerified || isFinishing || isDestroyed) {
            return@evaluateJavascript
        }
        Log.d(TAG, "clickPortalLogout#$logoutSearchAttempts fallback=$logoutFallbackTriggered elapsed=${SystemClock.elapsedRealtime() - logoutSearchStartedAt}ms jsResult=$result")

        if (result?.contains("LOGOUT_CLICKED") == true || result?.contains("ALREADY_LOGGED_OUT") == true) {
            stage = Stage.VERIFY_LOGOUT
            logoutVerifyAttempts = 0
            logoutVerifyRunning = false
            workflowStatus("VERIFYING PORTAL LOGOUT")
            handler.removeCallbacks(verifyLogoutRunnable)
            val verifyDelay = if (result.contains("ALREADY_LOGGED_OUT")) 150L else 900L
            handler.postDelayed(verifyLogoutRunnable, verifyDelay)
        } else {
            val nowAfter = SystemClock.elapsedRealtime()
            val remainingMs = LOGOUT_SEARCH_TIMEOUT_MS - (nowAfter - logoutSearchStartedAt)
            if (remainingMs <= 0L) {
                Log.e(TAG, "Portal Logout control not found within 60s budget")
                connectivityManager?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }
                stage = Stage.IDLE
                statusText("● PORTAL ACTION NOT FOUND", red)
                return@evaluateJavascript
            }
            val curUrl = if (::webView.isInitialized) webView.url.orEmpty() else ""
            val lostPage = curUrl.isBlank() ||
                curUrl == "about:blank" ||
                curUrl.startsWith("chrome-error:", ignoreCase = true)
            val controlPage = detectedLogoutControl?.pageUrl?.takeIf { PortalNetworkHelper.isValidHttpUrl(it) }
            val basePortalPage = portalUrl.takeIf { PortalNetworkHelper.isValidHttpUrl(it) }
            val reloadTarget = if (
                controlPage != null &&
                basePortalPage != null &&
                controlPage != basePortalPage &&
                lastLogoutPageReloadTarget == controlPage
            ) {
                basePortalPage
            } else {
                controlPage ?: basePortalPage ?: portalUrl
            }
            if ((lostPage || nowAfter - lastLogoutPageReloadAt >= 8000L) &&
                PortalNetworkHelper.isValidHttpUrl(reloadTarget)
            ) {
                lastLogoutPageReloadAt = nowAfter
                lastLogoutPageReloadTarget = reloadTarget
                awaitingLogoutPageReload = true
                webView.loadUrl(reloadTarget)
            } else {
                handler.postDelayed(logoutRetryRunnable, 1000L)
            }
        }
    }
}

private fun verifyPortalLogout() {
    if (stage != Stage.VERIFY_LOGOUT || logoutVerifyRunning || stepLogoutVerified || isFinishing || isDestroyed) return

    if (!logoutFallbackTriggered && !isVpnConnected()) {
        onVpnStateChanged(false)
        return
    }

    handler.removeCallbacks(verifyLogoutRunnable)
    logoutVerifyRunning = true
    logoutVerifyAttempts++

    val expectedSession = workflowSessionId
    val previousPage = detectedLogoutControl?.pageUrl ?: portalUrl
    val script = PortalJsScripts.buildVerifyLogoutScript(previousPage)

    webView.evaluateJavascript(script) { result ->
        logoutVerifyRunning = false
        if (stage != Stage.VERIFY_LOGOUT || expectedSession != workflowSessionId || stepLogoutVerified || isFinishing || isDestroyed) {
            return@evaluateJavascript
        }
        Log.d(TAG, "verifyPortalLogout#$logoutVerifyAttempts fallback=$logoutFallbackTriggered jsResult=$result")

        when {
            result?.contains("LOGOUT_VERIFIED_") == true -> {
                cancelVpnFallbackTimer()
                stepLogoutVerified = true
                workflowStatus("PORTAL LOGOUT SUCCESS")
                pushTerminalEvent("INTERNET NEXT PROCESS RUNNING", cyan, allowPortalWord = false)
                stage = Stage.WAIT_SECOND_LOGIN
                loginActionSearchAttempts = 0
                loginActionSearchRunning = false
                secondFormSearchAttempts = 0
                secondLoginButtonFound = false
                startSecondLoginTimer()
                clickPortalLoginAgent()
            }

            result?.contains("LOGOUT_ERROR_PAGE") == true -> {
                scheduleLogoutRetryAfterNetworkError()
            }

            result?.contains("LOGOUT_STILL_PRESENT") == true -> {
                val underLogoutBudget = logoutSearchStartedAt > 0L &&
                    (SystemClock.elapsedRealtime() - logoutSearchStartedAt) < LOGOUT_SEARCH_TIMEOUT_MS
                if ((logoutVerifyAttempts == 4 || logoutVerifyAttempts == 8 || logoutVerifyAttempts == 12) &&
                    underLogoutBudget
                ) {
                    stage = Stage.LOGOUT
                    clickPortalLogout()
                } else if (logoutVerifyAttempts < 24) {
                    handler.postDelayed(verifyLogoutRunnable, 650L)
                } else {
                    Log.w(TAG, "Portal Logout button remained present after $logoutVerifyAttempts verification checks")
                    connectivityManager?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }
                    stage = Stage.IDLE
                    statusText("● PORTAL RESET NOT CONFIRMED", red)
                }
            }

            else -> {
                if (logoutVerifyAttempts < 24) {
                    handler.postDelayed(verifyLogoutRunnable, 650L)
                } else {
                    Log.w(TAG, "Portal Logout verification timed out ($result)")
                    connectivityManager?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }
                    stage = Stage.IDLE
                    statusText("● PORTAL VERIFICATION TIMEOUT", red)
                }
            }
        }
    }
}

private fun startSecondLoginTimer() {
    stopSecondLoginTimer()

    secondLoginTimerStartedAt = SystemClock.elapsedRealtime()
    secondLoginElapsedSeconds = 0L
    secondLoginTimerRunning = true

    secondLoginTimerStatus.text = "SECOND LOGIN SEARCH: 0s"
    secondLoginStageStatus.text = "SEARCHING FOR SECOND LOGIN BUTTON"

    handler.removeCallbacks(timerUpdater)
    handler.post(timerUpdater)
}

private fun stopSecondLoginTimer() {
    if (secondLoginTimerRunning) {
        secondLoginElapsedSeconds =
            (SystemClock.elapsedRealtime() -
                secondLoginTimerStartedAt) / 1000L
    }

    secondLoginTimerRunning = false
    handler.removeCallbacks(timerUpdater)
}

private fun clickPortalLoginAgent() {
    if (stage != Stage.WAIT_SECOND_LOGIN || loginActionSearchRunning || isFinishing || isDestroyed) return

    handler.removeCallbacks(secondLoginAgentRunnable)

    if (loginActionSearchAttempts >= 12) {
        stopSecondLoginTimer()
        if (stepLogoutVerified && (isVpnConnected() || logoutFallbackTriggered)) {
            Log.i(TAG, "Second login action link not required or absent after 12 attempts; proceeding to Google & internet verification")
            stepSecondSignInCompleted = true
            startInAppInternetRefreshCheck()
        } else {
            connectivityManager?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }
            Log.w(TAG, "Second login action button not found and prerequisites missing")
            secondLoginStageStatus.text = "SECOND LOGIN BUTTON NOT FOUND"
            secondLoginStageStatus.setTextColor(red)
        }
        return
    }

    loginActionSearchRunning = true
    loginActionSearchAttempts++

    val expectedSession = workflowSessionId
    val script = PortalJsScripts.buildSecondLoginAgentScript()

    webView.evaluateJavascript(script) { result ->
        loginActionSearchRunning = false

        if (stage != Stage.WAIT_SECOND_LOGIN || expectedSession != workflowSessionId || isFinishing || isDestroyed) {
            return@evaluateJavascript
        }
        Log.d(TAG, "clickPortalLoginAgent#$loginActionSearchAttempts jsResult=$result")

        if (result?.contains("PAGE_LOADING") == true) {
            handler.postDelayed(secondLoginAgentRunnable, 350)
        } else if (result?.contains("LOGIN_AGENT_FORM_ALREADY_OPEN") == true) {
            secondLoginButtonFound = true
            stepSecondSignInCompleted = true
            secondFormSearchAttempts = 0
            stopSecondLoginTimer()
            secondLoginStageStatus.text = "SECOND LOGIN FORM READY"
            startInAppInternetRefreshCheck()
        } else if (result?.contains("LOGIN_AGENT_CLICKED") == true) {
            secondLoginButtonFound = true
            secondFormSearchAttempts = 0

            stopSecondLoginTimer()
            secondLoginStageStatus.text = "LOGIN BUTTON CLICKED"

            handler.postDelayed(secondFormCheckRunnable, 500)
        } else if (loginActionSearchAttempts < 12) {
            handler.postDelayed(secondLoginAgentRunnable, 1000)
        } else {
            stopSecondLoginTimer()
            if (stepLogoutVerified && (isVpnConnected() || logoutFallbackTriggered)) {
                Log.i(TAG, "Second login action button exhausted after 12 attempts; proceeding to Google & internet verification")
                stepSecondSignInCompleted = true
                startInAppInternetRefreshCheck()
            } else {
                connectivityManager?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }
                Log.w(TAG, "Second login action button exhausted after 12 attempts")
                secondLoginStageStatus.text = "SECOND LOGIN BUTTON NOT FOUND"
                secondLoginStageStatus.setTextColor(red)
            }
        }
    }
}

private fun checkSecondLoginForm() {
    if (stage != Stage.WAIT_SECOND_LOGIN || isFinishing || isDestroyed) return
    if (!secondLoginButtonFound || secondFormCheckRunning) return

    handler.removeCallbacks(secondFormCheckRunnable)
    secondFormCheckRunning = true
    secondFormSearchAttempts++

    val formScript = PortalJsScripts.buildSecondLoginFormScript()

    webView.evaluateJavascript(formScript) { result ->
        if (stage != Stage.WAIT_SECOND_LOGIN || isFinishing || isDestroyed) {
            secondFormCheckRunning = false
            return@evaluateJavascript
        }

        if (result?.contains("SECOND_FORM_READY") == true) {
            secondFormCheckRunning = false
            stepSecondSignInCompleted = true
            startInAppInternetRefreshCheck()
        } else if (secondFormSearchAttempts < 10) {
            secondFormCheckRunning = false
            workflowStatus("WAITING FOR SECOND LOGIN FORM...")
            handler.postDelayed(secondFormCheckRunnable, 800)
        } else {
            secondFormCheckRunning = false
            Log.i(TAG, "Second login form check reached limit ($secondFormSearchAttempts); proceeding to Google & internet verification")
            stepSecondSignInCompleted = true
            startInAppInternetRefreshCheck()
        }
    }
}  

private fun startInAppInternetRefreshCheck() {
    if (stage == Stage.CHECK_INTERNET || netWorkingVerified || isFinishing || isDestroyed) return

    stage = Stage.CHECK_INTERNET
    loginSubmitted = true
    secondFormCheckRunning = false
    googlePageLoadedInWebView = false
    realInternetProbeVerified = hasValidatedInternet()
    stopSecondLoginTimer()

    val cm = connectivityManager
        ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).also {
            connectivityManager = it
        }
    PortalNetworkHelper.clearProcessNetworkBinding(cm)

    if (::secondLoginStageStatus.isInitialized) {
        secondLoginStageStatus.text = "REFRESHING IN-APP — CHECKING NET..."
        secondLoginStageStatus.setTextColor(cyan)
    }

    workflowStatus("REFRESHING TO CHECK INTERNET...")
    pushTerminalEvent("INTERNET NEXT PROCESS RUNNING", cyan, allowPortalWord = false)
    terminalFeed.lastGoogleRefreshResult = "RUNNING"

    netCheckRefreshAttempt = 0
    netCheckPageHasError = false
    if (::webView.isInitialized) {
        webView.settings.cacheMode = WebSettings.LOAD_NO_CACHE
        webView.clearCache(false)
    }

    loadNextNetCheckPage()
    if (!realInternetProbeVerified) {
        startLiveNetWorkingCheck()
    }
}

private fun scheduleNextNetCheckRefresh(delayMs: Long = 1000L) {
    if (
        stage != Stage.CHECK_INTERNET ||
        googlePageLoadedInWebView ||
        netWorkingVerified ||
        isFinishing ||
        isDestroyed
    ) return
    handler.removeCallbacks(netCheckRefreshRunnable)
    handler.postDelayed(netCheckRefreshRunnable, delayMs)
}

private fun loadNextNetCheckPage() {
    if (
        stage != Stage.CHECK_INTERNET ||
        googlePageLoadedInWebView ||
        netWorkingVerified ||
        isFinishing ||
        isDestroyed
    ) return
    if (!::webView.isInitialized) return

    handler.removeCallbacks(netCheckRefreshRunnable)
    handler.removeCallbacks(netCheckPageTimeoutRunnable)

    connectivityManager?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }

    netCheckRefreshAttempt++
    netCheckPageHasError = false

    val checkUrl = "${googleCheckUrl}?ul_chk=${System.currentTimeMillis()}"
    workflowStatus("REFRESHING GOOGLE ($netCheckRefreshAttempt)...")
    terminalFeed.lastGoogleRefreshResult = "REFRESH #$netCheckRefreshAttempt"
    pushTerminalEvent("NEXT STEP: GOOGLE REFRESH", cyan, allowPortalWord = false)

    webView.stopLoading()
    webView.loadUrl(checkUrl)
    handler.postDelayed(netCheckPageTimeoutRunnable, 2200L)
}

private fun isValidGoogleCheckUrl(url: String?): Boolean {
    if (url.isNullOrBlank()) return false
    val lower = url.lowercase(Locale.ROOT)
    if (
        lower.startsWith("about:") ||
        lower.startsWith("chrome-error:") ||
        lower.startsWith("data:") ||
        !lower.startsWith("https://")
    ) {
        return false
    }

    val loadedHost = try { Uri.parse(url).host?.lowercase(Locale.ROOT) } catch (_: Exception) { null }
    val portalHost = try { Uri.parse(portalUrl).host?.lowercase(Locale.ROOT) } catch (_: Exception) { null }
    if (loadedHost.isNullOrBlank()) return false
    if (!portalHost.isNullOrBlank() && loadedHost == portalHost) return false

    return loadedHost == "google.com" ||
        loadedHost.endsWith(".google.com") ||
        loadedHost.matches(Regex("^(www\\.)?google\\.[a-z]{2,3}(\\.[a-z]{2})?$"))
}

private fun verifyCheckInternetPageLoaded(url: String?) {
    if (
        stage != Stage.CHECK_INTERNET ||
        googlePageLoadedInWebView ||
        netWorkingVerified ||
        isFinishing ||
        isDestroyed
    ) return

    handler.removeCallbacks(netCheckPageTimeoutRunnable)

    if (netCheckPageHasError || !isValidGoogleCheckUrl(url)) {
        scheduleNextNetCheckRefresh(1000L)
        return
    }

    val expectedSession = workflowSessionId
    val script = """
        (function(){
          var href = (window.location && window.location.href) ? window.location.href : '';
          if (!href || href.indexOf('chrome-error://') === 0 || href === 'about:blank') return 'ERROR_PAGE';
          if (!/google\./i.test(window.location.hostname || '')) return 'NOT_GOOGLE';
          if (document.querySelector('input[type=password]')) return 'PORTAL_PAGE';
          var text = (document.body ? document.body.innerText : '').trim();
          var title = (document.title || '').trim();
          if (text.length < 2 && title.length === 0) return 'EMPTY_PAGE';
          return 'PAGE_OPENED';
        })();
    """.trimIndent()

    webView.evaluateJavascript(script) { result ->
        if (
            stage != Stage.CHECK_INTERNET ||
            googlePageLoadedInWebView ||
            netWorkingVerified ||
            expectedSession != workflowSessionId ||
            isFinishing ||
            isDestroyed
        ) {
            return@evaluateJavascript
        }
        if (result?.contains("PAGE_OPENED") == true) {
            googlePageLoadedInWebView = true
            terminalFeed.lastGoogleRefreshResult = "LOADED OK"
            pushTerminalEvent("GOOGLE REFRESH: LOADED OK", green, allowPortalWord = false)
            // Stop refreshing Google once it genuinely opened in WebView.
            handler.removeCallbacks(netCheckRefreshRunnable)
            handler.removeCallbacks(netCheckPageTimeoutRunnable)
            if (hasValidatedInternet()) {
                realInternetProbeVerified = true
                terminalFeed.lastInternetCheckResult = "VALIDATED"
            }
            Log.i(TAG, "Google loaded in WebView (realInternetProbeVerified=$realInternetProbeVerified, vpn=${isVpnConnected()}, fallback=$logoutFallbackTriggered)")
            if (realInternetProbeVerified && (isVpnConnected() || logoutFallbackTriggered)) {
                markInternetConnected()
            } else {
                workflowStatus("GOOGLE LOADED — VERIFYING INTERNET & VPN...")
                if (!realInternetProbeVerified) {
                    startLiveNetWorkingCheck()
                }
            }
        } else {
            terminalFeed.lastGoogleRefreshResult = "RETRY"
            pushTerminalEvent("GOOGLE REFRESH: RETRY", red, allowPortalWord = false)
            scheduleNextNetCheckRefresh(1000L)
        }
    }
}

private fun markInternetConnected() {
    if (netWorkingVerified || isFinishing || isDestroyed) return

    val vpnOrFallbackSatisfied =
        (stepVpnConnectedConfirmed && stepReturnedFromVpnToWebView && isVpnConnected()) ||
            (logoutFallbackTriggered && stepLogoutVerified)

    val allStepsReady =
        stepNotificationUrlDetected &&
            stepOriginalPortalOpened &&
            stepLoginCompleted &&
            stepLogoutControlDetected &&
            vpnOrFallbackSatisfied &&
            stepLogoutVerified &&
            stepSecondSignInCompleted &&
            googlePageLoadedInWebView &&
            realInternetProbeVerified

    if (!allStepsReady) {
        Log.d(
            TAG,
            "markInternetConnected blocked: notif=$stepNotificationUrlDetected opened=$stepOriginalPortalOpened " +
                "login=$stepLoginCompleted logoutCtrl=$stepLogoutControlDetected vpnStep=$stepVpnConnectedConfirmed " +
                "retVpn=$stepReturnedFromVpnToWebView fallback=$logoutFallbackTriggered logoutVer=$stepLogoutVerified second=$stepSecondSignInCompleted " +
                "google=$googlePageLoadedInWebView netProbe=$realInternetProbeVerified vpnNow=${isVpnConnected()}"
        )
        return
    }

    cancelVpnFallbackTimer()
    handler.removeCallbacks(netCheckRefreshRunnable)
    handler.removeCallbacks(netCheckPageTimeoutRunnable)
    handler.removeCallbacks(liveNetCheckRunnable)

    netWorkingVerified = true
    netCheckRunning = false
    stage = Stage.FINISHED
    completedSessionUrl = portalUrl
    terminalFeed.lastInternetCheckResult = "VERIFIED"
    pushTerminalEvent("STATUS: CONNECTED VERIFIED", green, allowPortalWord = false)
    Log.i(TAG, "Workflow FINISHED — internet & VPN verified (portal=$portalUrl)")

    if (::webView.isInitialized) {
        webView.settings.cacheMode = WebSettings.LOAD_DEFAULT
    }

    statusText("● CONNECTED", green)

    if (::secondLoginStageStatus.isInitialized) {
        secondLoginStageStatus.text = "GOOGLE REFRESHED • AUTOMATION DONE"
        secondLoginStageStatus.setTextColor(green)
    }

    showFloatingConnectedStatus()
    loadIpDashboard()
    updateIpDetails()
    refreshIpLocationIfNeeded(force = true)
}

private fun startLiveNetWorkingCheck() {
    if (
        netCheckRunning ||
        netWorkingVerified ||
        realInternetProbeVerified ||
        (stage != Stage.CHECK_INTERNET && stage != Stage.FINISHED) ||
        isFinishing ||
        isDestroyed
    ) {
        return
    }

    handler.removeCallbacks(liveNetCheckRunnable)
    netCheckRunning = true
    val expectedSession = workflowSessionId

    netCheckExecutor.execute {
        val working = isRealInternetResponding() || hasValidatedInternet()

        runOnUiThread {
            netCheckRunning = false
            if (
                expectedSession != workflowSessionId ||
                (stage != Stage.CHECK_INTERNET && stage != Stage.FINISHED) ||
                netWorkingVerified ||
                isFinishing ||
                isDestroyed
            ) return@runOnUiThread

            if (working) {
                realInternetProbeVerified = true
                terminalFeed.lastInternetCheckResult = "204 OK"
                pushTerminalEvent("INTERNET CHECK: 204 OK", green, allowPortalWord = false)
                Log.i(TAG, "Real internet probe succeeded (googleLoaded=$googlePageLoadedInWebView, vpn=${isVpnConnected()}, fallback=$logoutFallbackTriggered)")
                if (googlePageLoadedInWebView && (isVpnConnected() || logoutFallbackTriggered)) {
                    markInternetConnected()
                } else {
                    if (::webView.isInitialized && isValidGoogleCheckUrl(webView.url)) {
                        verifyCheckInternetPageLoaded(webView.url)
                    } else {
                        workflowStatus("WAITING FOR GOOGLE PAGE LOAD...")
                    }
                }
            } else {
                terminalFeed.lastInternetCheckResult = "UNAVAILABLE"
                pushTerminalEvent("INTERNET CHECK: UNAVAILABLE", red, allowPortalWord = false)
                workflowStatus("CHECKING INTERNET CONNECTION...")
                handler.postDelayed(liveNetCheckRunnable, 1000L)
            }
        }
    }
}

private fun isRealInternetResponding(): Boolean {
    val testUrls = listOf(
        "https://clients3.google.com/generate_204",
        "https://connectivitycheck.gstatic.com/generate_204",
        "http://connectivitycheck.gstatic.com/generate_204",
        "https://www.google.com/generate_204",
        "https://www.google.com/"
    )
    val cm = connectivityManager
        ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager)
    val activeNet = cm?.activeNetwork
    for (testUrl in testUrls) {
        var conn: HttpURLConnection? = null
        try {
            val urlObj = URL(testUrl)
            conn = (activeNet?.openConnection(urlObj) ?: urlObj.openConnection()) as HttpURLConnection
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 2200
            conn.readTimeout = 2200
            conn.useCaches = false
            conn.requestMethod = "GET"
            val code = conn.responseCode
            if (code == 204 || (code in 200..299 && testUrl.endsWith("/"))) {
                return true
            }
        } catch (_: Exception) {
        } finally {
            conn?.disconnect()
        }
    }
    return false
}

private fun hasValidatedInternet(): Boolean {  
    return try {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
        val network = cm.activeNetwork ?: return false
        cm.getNetworkCapabilities(network)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
    } catch (_: Exception) {
        false
    }
}  

private fun updateInternetStatus() {  
    if (!::internetStatus.isInitialized) return  

    val validated = hasValidatedInternet()  
    refreshNetworkTelemetry(emitOnChange = true)

    internetStatus.text =  
        if (validated) "INTERNET: VERIFIED"  
        else "INTERNET: NOT VERIFIED"  

    internetStatus.setTextColor(if (validated) green else red)  

    if (stage == Stage.CHECK_INTERNET && googlePageLoadedInWebView && !netWorkingVerified && validated && (isVpnConnected() || logoutFallbackTriggered)) {
        realInternetProbeVerified = true
        markInternetConnected()
    }

    if (  
        stage == Stage.FINISHED &&  
        (isVpnConnected() || logoutFallbackTriggered) &&  
        validated &&  
        !dashboardShown  
    ) {  
        loadIpDashboard()  
    }  
}  

private fun loadIpDashboard() {  
    if (  
        dashboardShown ||  
        (!isVpnConnected() && !logoutFallbackTriggered) ||  
        !(hasValidatedInternet() || netWorkingVerified)  
    ) return  

    dashboardShown = true  
    if (netWorkingVerified) {
        statusText("● CONNECTED", green)
    }

    updateIpDetails()  
}  

private fun getSecretKey(): SecretKey {  
    val keyStore = java.security.KeyStore.getInstance("AndroidKeyStore")  
    keyStore.load(null)  

    val oldKey = keyStore.getKey(KEY_ALIAS, null)  
    if (oldKey is SecretKey) return oldKey  

    val generator = KeyGenerator.getInstance(  
        KeyProperties.KEY_ALGORITHM_AES,  
        "AndroidKeyStore"  
    )  

    val spec = KeyGenParameterSpec.Builder(  
        KEY_ALIAS,  
        KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT  
    )  
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)  
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)  
        .setRandomizedEncryptionRequired(true)  
        .build()  

    generator.init(spec)  
    return generator.generateKey()  
}  

private fun saveCredentials(  
    username: String,  
    password: String  
): Boolean = try {  
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")  
    cipher.init(Cipher.ENCRYPT_MODE, getSecretKey())  

    val encrypted = cipher.doFinal(  
        "$username\n$password".toByteArray(StandardCharsets.UTF_8)  
    )  

    getSharedPreferences(PREFS, MODE_PRIVATE)  
        .edit()  
        .putString(  
            "iv",  
            Base64.encodeToString(cipher.iv, Base64.NO_WRAP)  
        )  
        .putString(  
            "data",  
            Base64.encodeToString(encrypted, Base64.NO_WRAP)  
        )  
        .apply()  

    true  
} catch (_: Exception) {  
    false  
}  

private fun readCredentials(): Pair<String, String>? {  
    return try {  
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)  

        val ivText = prefs.getString("iv", null) ?: return null  
        val dataText = prefs.getString("data", null) ?: return null  

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")  

        cipher.init(  
            Cipher.DECRYPT_MODE,  
            getSecretKey(),  
            GCMParameterSpec(  
                128,  
                Base64.decode(ivText, Base64.NO_WRAP)  
            )  
        )  

        val plain = cipher.doFinal(  
            Base64.decode(dataText, Base64.NO_WRAP)  
        ).toString(StandardCharsets.UTF_8)  

        val parts = plain.split("\n", limit = 2)  

        if (parts.size != 2) null  
        else Pair(parts[0], parts[1])  
    } catch (_: Exception) {  
        null  
    }  
}  

private fun registerWifiPortalReceiver() {
    if (wifiPortalReceiverRegistered) return
    try {
        val filter = IntentFilter(ACTION_WIFI_PORTAL_DETECTED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(wifiPortalReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(wifiPortalReceiver, filter)
        }
        wifiPortalReceiverRegistered = true
    } catch (_: Exception) {
        wifiPortalReceiverRegistered = false
    }
}

private fun registerVpnFallbackTimeoutReceiver() {
    if (wifiFallbackTimeoutReceiverRegistered) return
    try {
        val filter = IntentFilter(PortalMonitorService.ACTION_VPN_FALLBACK_TIMEOUT)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(vpnFallbackTimeoutReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(vpnFallbackTimeoutReceiver, filter)
        }
        wifiFallbackTimeoutReceiverRegistered = true
    } catch (_: Exception) {
        wifiFallbackTimeoutReceiverRegistered = false
    }
}

@Suppress("DEPRECATION")
private fun registerWifiStateReceiver() {
    if (wifiStateReceiverRegistered) return
    try {
        val filter = IntentFilter().apply {
            addAction(android.net.wifi.WifiManager.NETWORK_STATE_CHANGED_ACTION)
            addAction(android.net.wifi.WifiManager.WIFI_STATE_CHANGED_ACTION)
        }
        registerReceiver(wifiStateReceiver, filter)
        wifiStateReceiverRegistered = true
    } catch (_: Exception) {
        wifiStateReceiverRegistered = false
    }
}

private fun registerSystemBatteryReceiver() {
    if (systemBatteryReceiverRegistered) return
    try {
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_BATTERY_CHANGED)
            addAction(Intent.ACTION_POWER_CONNECTED)
            addAction(Intent.ACTION_POWER_DISCONNECTED)
            addAction(Intent.ACTION_BATTERY_LOW)
            addAction(Intent.ACTION_BATTERY_OKAY)
        }
        val sticky = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(systemBatteryReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(systemBatteryReceiver, filter)
        }
        refreshSystemMetrics(sticky)
        systemBatteryReceiverRegistered = true
    } catch (_: Exception) {
        systemBatteryReceiverRegistered = false
    }
}

private fun pushTerminalEvent(
    rawLine: String,
    color: Int = cyan,
    allowPortalWord: Boolean = false
) {
    terminalFeed.pushEvent(rawLine, color, allowPortalWord)
}

private fun syncTerminalVpnState(connected: Boolean, isInitialSeed: Boolean = false) {
    val prev = lastObservedVpnForTerminal
    lastObservedVpnForTerminal = connected
    terminalFeed.vpnConnected = connected

    if (connected) {
        if (vpnConnectedWallMs == 0L || prev == false) {
            vpnConnectedWallMs = System.currentTimeMillis()
            vpnConnectedElapsedMs = SystemClock.elapsedRealtime()
        }
        terminalFeed.vpnConnectedAtWallMs = vpnConnectedWallMs
        terminalFeed.vpnConnectedAtElapsedMs = vpnConnectedElapsedMs
        if (prev == false) {
            val atTime = TerminalSanitizer.formatWallTimeHms(vpnConnectedWallMs)
            pushTerminalEvent("VPN CONNECTED AT $atTime", green, allowPortalWord = false)
            pushTerminalEvent("VPN CONNECTED — NOW NEXT STEP RUNNING", green, allowPortalWord = false)
            refreshIpLocationIfNeeded(force = true)
        } else if (isInitialSeed) {
            val atTime = TerminalSanitizer.formatWallTimeHms(vpnConnectedWallMs)
            pushTerminalEvent("VPN STATUS: ON @$atTime", green, allowPortalWord = false)
        }
    } else {
        vpnConnectedWallMs = 0L
        vpnConnectedElapsedMs = 0L
        vpnPublicIp = null
        terminalFeed.vpnConnectedAtWallMs = 0L
        terminalFeed.vpnConnectedAtElapsedMs = 0L
        terminalFeed.vpnPublicIp = null
        terminalFeed.vpnGeo = null
        if (prev == true) {
            val atTime = TerminalSanitizer.formatWallTimeHms(System.currentTimeMillis())
            pushTerminalEvent("VPN DISCONNECTED AT $atTime", red, allowPortalWord = false)
            refreshIpLocationIfNeeded(force = true)
        } else if (isInitialSeed) {
            pushTerminalEvent("VPN STATUS: DISCONNECTED", cyan, allowPortalWord = false)
        }
    }
}

private fun refreshNetworkTelemetry(emitOnChange: Boolean) {
    val cm = connectivityManager
        ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager)?.also {
            connectivityManager = it
        }
    val active = cm?.activeNetwork
    val caps = active?.let { cm.getNetworkCapabilities(it) }
    val validated = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
    val hasWifi = PortalNetworkHelper.findWifiNetwork(cm ?: return) != null ||
        caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
    val hasCellular = caps?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true
    val hasEthernet = caps?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true
    val vpnOn = PortalNetworkHelper.isVpnConnected(cm)

    val transportLabel = when {
        vpnOn && hasWifi -> "VPN+WIFI"
        vpnOn && hasCellular -> "VPN+MOBILE"
        vpnOn -> "VPN"
        hasWifi -> "WIFI"
        hasCellular -> "MOBILE"
        hasEthernet -> "ETHERNET"
        else -> "NONE"
    }

    terminalFeed.networkTransport = transportLabel
    terminalFeed.internetValidated = validated
    if (validated && terminalFeed.lastInternetCheckResult == "PENDING") {
        terminalFeed.lastInternetCheckResult = "VALIDATED"
    }

    if (emitOnChange) {
        val prevTransport = lastObservedTransportLabel
        if (prevTransport != null && prevTransport != transportLabel) {
            if (transportLabel == "NONE") {
                pushTerminalEvent("NET LOST: OFFLINE", red, allowPortalWord = false)
            } else {
                pushTerminalEvent("NET CHANGE: $prevTransport -> $transportLabel", cyan, allowPortalWord = false)
            }
        } else if (prevTransport == null) {
            pushTerminalEvent("NET LINK: $transportLabel", if (transportLabel == "NONE") red else cyan, allowPortalWord = false)
        }

        val prevInet = lastObservedInternetValidated
        if (prevInet != null && prevInet != validated) {
            pushTerminalEvent(
                if (validated) "INTERNET: CONNECTED" else "INTERNET: DISCONNECTED",
                if (validated) green else red,
                allowPortalWord = false
            )
        } else if (prevInet == null) {
            pushTerminalEvent(
                if (validated) "INTERNET: CONNECTED" else "INTERNET: DISCONNECTED",
                if (validated) green else red,
                allowPortalWord = false
            )
        }
    }

    lastObservedTransportLabel = transportLabel
    lastObservedInternetValidated = validated
}

private fun refreshSystemMetrics(batteryIntent: Intent?) {
    try {
        val batIntent = batteryIntent ?: registerReceiver(
            null,
            IntentFilter(Intent.ACTION_BATTERY_CHANGED)
        )
        if (batIntent != null) {
            val level = batIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = batIntent.getIntExtra(BatteryManager.EXTRA_SCALE, 100).coerceAtLeast(1)
            val pct = if (level >= 0) ((level * 100f) / scale).toInt().coerceIn(0, 100) else -1
            val statusInt = batIntent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            val plugged = batIntent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
            val plugTag = when (plugged) {
                BatteryManager.BATTERY_PLUGGED_AC -> "AC"
                BatteryManager.BATTERY_PLUGGED_USB -> "USB"
                BatteryManager.BATTERY_PLUGGED_WIRELESS -> "WL"
                else -> ""
            }
            val chargeStr = when (statusInt) {
                BatteryManager.BATTERY_STATUS_CHARGING -> if (plugTag.isNotEmpty()) "CHG($plugTag)" else "CHARGING"
                BatteryManager.BATTERY_STATUS_FULL -> "FULL"
                BatteryManager.BATTERY_STATUS_DISCHARGING -> "DISCHG"
                BatteryManager.BATTERY_STATUS_NOT_CHARGING -> "IDLE"
                else -> "UNAVAILABLE"
            }
            terminalFeed.batteryPercent = pct
            terminalFeed.chargingStatus = chargeStr
            if (lastBatteryPct != -1 && pct != lastBatteryPct && pct >= 0 && (pct % 10 == 0 || kotlin.math.abs(pct - lastBatteryPct) >= 5)) {
                pushTerminalEvent("SYS: BATTERY $pct% ($chargeStr)", cyan)
            }
            if (pct >= 0) lastBatteryPct = pct
            lastChargingLabel = chargeStr
        } else {
            val bm = getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
            val pct = bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
            if (pct in 0..100) {
                terminalFeed.batteryPercent = pct
                terminalFeed.chargingStatus = if (bm?.isCharging == true) "CHARGING" else "DISCHG"
            }
        }
    } catch (_: Exception) {
    }

    try {
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        if (am != null) {
            val mi = ActivityManager.MemoryInfo()
            am.getMemoryInfo(mi)
            terminalFeed.availRamMb = mi.availMem / (1024L * 1024L)
            terminalFeed.totalRamMb = mi.totalMem / (1024L * 1024L)
            terminalFeed.lowMemory = mi.lowMemory
        }
    } catch (_: Exception) {
    }

    try {
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        if (pm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            terminalFeed.powerSaveMode = pm.isPowerSaveMode
        }
    } catch (_: Exception) {
    }
}

private fun syncTerminalLicenseMetrics(emitEvent: Boolean = false) {
    try {
        val t = ActivationManager.getTerminalTelemetry(this)
        terminalFeed.licenseMaskedKey = t.maskedKey
        terminalFeed.licenseLocalStatus = t.localStatus
        terminalFeed.licenseExpirySummary = t.expirySummary
        terminalFeed.licenseServerStatus = t.lastServerStatus
        terminalFeed.licenseDeviceStatus = t.deviceValidation
        if (emitEvent) {
            val statusColor = if (t.localStatus == ActivationManager.STATUS_ACTIVE) green else red
            pushTerminalEvent("KEY CHECK: ${t.maskedKey} [${t.localStatus}]", statusColor)
            pushTerminalEvent("EXPIRY CHECK: ${t.expirySummary}", statusColor)
            pushTerminalEvent("DEV VALIDATION: ${t.deviceValidation}", cyan)
        }
    } catch (_: Exception) {
    }
}

private fun hasIncomingPortalLaunchIntent(launchIntent: Intent?): Boolean {
    if (launchIntent == null) return false
    return launchIntent.action == Intent.ACTION_VIEW ||
        launchIntent.action == ACTION_OPEN_PORTAL ||
        launchIntent.action == Intent.ACTION_SEND
}

private fun extractIncomingPortalUrl(intent: Intent?): String? {
    if (intent == null) return null
    when (intent.action) {
        Intent.ACTION_VIEW -> {
            val uriString = intent.dataString ?: intent.data?.toString()
            if (PortalNetworkHelper.isUsablePortalUrl(uriString)) {
                return uriString
            }
            val extraUrl = intent.getStringExtra("detected_url")
            if (PortalNetworkHelper.isUsablePortalUrl(extraUrl)) {
                return extraUrl
            }
        }

        ACTION_OPEN_PORTAL -> {
            val extraUrl = intent.getStringExtra("detected_url")
            if (PortalNetworkHelper.isUsablePortalUrl(extraUrl)) {
                return extraUrl
            }
        }

        Intent.ACTION_SEND -> {
            val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)
            if (!sharedText.isNullOrBlank()) {
                val match = Regex("""https?://[^\s<>"']+""", RegexOption.IGNORE_CASE)
                    .find(sharedText)
                    ?.value
                    ?.trimEnd('.', ',', ';', ')', ']', '}', '!', '?')
                if (PortalNetworkHelper.isUsablePortalUrl(match)) {
                    return match
                }
            }
        }
    }
    return null
}

private fun handleIncomingLaunchIntent(launchIntent: Intent?): Boolean {
    if (launchIntent == null) return false
    val action = launchIntent.action ?: return false

    if (action == VpnAutomationBridge.ACTION_RETURN_FROM_VPN) {
        launchIntent.action = null
        return true
    }

    if (action == VpnAutomationBridge.ACTION_RETURN_FROM_VPN_TIMEOUT) {
        launchIntent.action = null
        handler.post {
            if (!isFinishing && !isDestroyed) {
                checkAndTriggerVpnFallbackTimeout()
            }
        }
        return true
    }

    val incomingUrl = extractIncomingPortalUrl(launchIntent)
    if (!incomingUrl.isNullOrBlank()) {
        val detType = launchIntent.getStringExtra("detection_type")
            ?.takeIf { it.isNotBlank() }
            ?: WifiNotificationListener.TYPE_VIEW_WEBSITE
        val detAt = launchIntent.getLongExtra("detected_at", System.currentTimeMillis())
        saveCapturedUrlForCurrentNetwork(incomingUrl)
        WifiNotificationListener.markSessionCaptured(this, incomingUrl, detType)
        launchIntent.action = null
        launchIntent.data = null
        handler.post {
            handleDetectedPortalLaunch(
                detectedUrl = incomingUrl,
                detectionType = detType,
                detectedAt = detAt,
                forceIfIdleOrFinished = true
            )
        }
        return true
    }

    if (action == ACTION_OPEN_PORTAL || action == Intent.ACTION_VIEW) {
        val rawExtraUrl = launchIntent.getStringExtra("detected_url")
        val fallbackSession = WifiNotificationListener.getSessionCapturedPortal(this)
        val resolvedUrl = rawExtraUrl?.takeIf { PortalNetworkHelper.isUsablePortalUrl(it) }
            ?: fallbackSession?.first
        val detectionType = launchIntent.getStringExtra("detection_type")
            ?: fallbackSession?.second
            ?: if (action == Intent.ACTION_VIEW) WifiNotificationListener.TYPE_VIEW_WEBSITE else null
        val detectedAt = launchIntent.getLongExtra("detected_at", System.currentTimeMillis())
        launchIntent.action = null
        launchIntent.data = null
        handler.post {
            handleDetectedPortalLaunch(
                detectedUrl = resolvedUrl,
                detectionType = detectionType,
                detectedAt = detectedAt,
                forceIfIdleOrFinished = true
            )
        }
        return true
    }

    return false
}

private fun saveCapturedUrlForCurrentNetwork(
    url: String,
    preResolvedGateway: String? = null
) {
    if (!PortalNetworkHelper.isUsablePortalUrl(url)) {
        return
    }
    try {
        val now = System.currentTimeMillis()
        val gw = preResolvedGateway ?: run {
            val manager = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val wifi = manager.allNetworks.firstOrNull { n ->
                manager.getNetworkCapabilities(n)
                    ?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
            }
            getWifiGatewayIp(manager, wifi ?: manager.activeNetwork)
        }

        val prefs = getSharedPreferences("wifi_notification_links", Context.MODE_PRIVATE)
        val editor = prefs.edit()
            .putString("latest_url", url)
            .putLong("latest_url_time", now)
        if (!gw.isNullOrBlank()) {
            editor.putString("gateway_url_$gw", url)
                .putLong("gateway_url_${gw}_time", now)
        }
        editor.apply()
    } catch (_: Exception) {
    }
}

private fun showSystemPortalLinkDialog() {
    // No-op: popup removed to keep all workflow inside WebView.
}

private fun handleDetectedPortalLaunch(
    detectedUrl: String?,
    detectionType: String?,
    detectedAt: Long,
    forceIfIdleOrFinished: Boolean = false
) {
    if (!appInitialized || isFinishing || isDestroyed) return
    if (!ActivationManager.hasAccess(this)) return

    val normalizedUrl = detectedUrl?.trim()?.takeIf { PortalNetworkHelper.isUsablePortalUrl(it) }

    // Never interrupt an active mid-flow automation cycle unless a new explicit notification URL arrived.
    if (!forceIfIdleOrFinished && stage != Stage.IDLE && stage != Stage.FINISHED) return
    if (forceIfIdleOrFinished && stage != Stage.IDLE && stage != Stage.FINISHED) {
        if (normalizedUrl == null || normalizedUrl == portalUrl) return
    }

    // Capture once per Wi-Fi session: auto-open detection link only one time unless user taps Start/Notification.
    if (!forceIfIdleOrFinished) {
        if (autoLaunchConsumedForWifiSession) {
            return
        }
        if (stage == Stage.FINISHED &&
            (normalizedUrl == null || normalizedUrl == completedSessionUrl || normalizedUrl == activeSessionUrl)
        ) {
            return
        }
        if (normalizedUrl != null && normalizedUrl == activeSessionUrl && stage == Stage.IDLE && completedSessionUrl == normalizedUrl) {
            return
        }
        if (normalizedUrl == null &&
            detectionType == activeDetectionType &&
            System.currentTimeMillis() - lastAutoTriggerAt < 30_000L
        ) {
            return
        }
        if (detectedAt > 0L && detectedAt <= lastAutoTriggerAt) {
            return
        }
    }

    autoLaunchConsumedForWifiSession = true
    lastAutoTriggerAt = if (detectedAt > 0L) detectedAt else System.currentTimeMillis()
    if (normalizedUrl != null) {
        activeSessionUrl = normalizedUrl
    }
    if (!detectionType.isNullOrBlank()) {
        activeDetectionType = detectionType
    }

    try {
        val prefs = getSharedPreferences(WifiNotificationListener.PREFS, Context.MODE_PRIVATE)
        val editor = prefs.edit().putBoolean("pending_auto_start", false)
        if (!detectionType.isNullOrBlank()) {
            editor.putString("pending_detection_type", detectionType)
        }
        editor.apply()
        if (normalizedUrl != null) {
            val typeToSave = detectionType ?: activeDetectionType ?: WifiNotificationListener.TYPE_PORTAL_LOGIN
            WifiNotificationListener.markSessionCaptured(this, normalizedUrl, typeToSave, activeWifiFingerprint)
            saveCapturedUrlForCurrentNetwork(normalizedUrl)
        }
    } catch (_: Exception) {
    }

    startPortalProcess(userInitiated = forceIfIdleOrFinished)
}

override fun onNewIntent(intent: Intent?) {
    super.onNewIntent(intent)
    setIntent(intent)

    if (!appInitialized || intent == null) return
    handleIncomingLaunchIntent(intent)
}

override fun onResume() {
    super.onResume()
    isActivityInForeground = true
    VpnAutomationBridge.appInForeground = true
    PortalMonitorService.cancelVpnReturnNotification(this)

    ActivationManager.syncPendingPurchasedKeyToOpenDialog(this)

    if (!appInitialized) return

    if (!ActivationManager.isActivationDialogShowing()) {
        val pendingKey = ActivationManager.peekPendingPurchasedKey(this)
        if (!pendingKey.isNullOrBlank()) {
            ActivationManager.showAddKeyDialog(this, prefilledKey = pendingKey) {
                updateActivationStatus()
            }
        }
    }

    if (::webView.isInitialized) {
        webView.onResume()
    }

    terminalFeed.appActivityStatus = "APP: ULTRA LOADER [FG]"
    terminalFeed.extMonitorPermissionGranted = isVpnAutoConnectEnabled()
    refreshSystemMetrics(null)
    refreshNetworkTelemetry(emitOnChange = true)
    syncTerminalVpnState(isVpnConnected())
    updateRouterInfo()
    updateActivationStatus()
    updateNotificationAccessButton()
    updateVpnAutoAccessButton()
    updateInternetStatus()
    updateDeviceDataUsage()
    verifyLicenseWhenOnline()

    if (isNotificationAccessEnabled() &&
        stage == Stage.IDLE &&
        !autoLaunchConsumedForWifiSession &&
        WifiNotificationListener.getSessionCapturedPortal(this, activeWifiFingerprint) == null
    ) {
        // Only refresh notifications when idle and no session URL has been captured yet,
        // so switching back from Thunder VPN never re-triggers "Connected / Tap to view website".
        startMonitorService(refresh = true)
    }

    if (!ActivationManager.hasAccess(this)) {
        statusText("● ACTIVATION EXPIRED", red)

        ActivationManager.requireActivation(this) {
            updateActivationStatus()
        }
        return
    }

    if (netWorkingVerified && (isVpnConnected() || logoutFallbackTriggered)) {
        statusText("● CONNECTED", green)
        showFloatingConnectedStatus()
    } else if (stage == Stage.WAIT_VPN) {
        if (!logoutFallbackTriggered && hasVpnFallbackDeadlineExpired()) {
            checkAndTriggerVpnFallbackTimeout()
        } else {
            scheduleVpnFallbackTimeoutCheck()
            checkVpnStatus()
        }
    } else if (stage == Stage.LOGOUT && !vpnReturnDelayPending && !secondLoginTimerRunning) {
        if (logoutFallbackTriggered) {
            if (logoutStartedWhileBackgrounded && logoutSearchRunning && !stepLogoutVerified) {
                Log.w(TAG, "Resuming after backgrounded fallback Logout; restarting foreground Logout attempt")
                logoutSearchRunning = false
                logoutSearchStartedAt = SystemClock.elapsedRealtime()
            }
            logoutStartedWhileBackgrounded = false
            if (!logoutSearchRunning && !awaitingLogoutPageReload && !stepLogoutVerified) {
                clickPortalLogout()
            }
        } else if (!logoutSearchRunning && !awaitingLogoutPageReload) {
            if (isVpnConnected()) {
                stepVpnConnectedConfirmed = true
                if (!stepReturnedFromVpnToWebView) {
                    val claimed = synchronized(logoutStateLock) {
                        if (normalVpnLogoutStarted) {
                            true
                        } else if (!logoutFallbackTriggered && VpnAutomationBridge.tryClaimNormalVpnLogout()) {
                            normalVpnLogoutStarted = true
                            true
                        } else {
                            false
                        }
                    }
                    if (claimed) {
                        vpnReturnDelayPending = true
                        workflowStatus("VPN CONNECTED")
                        handler.removeCallbacks(vpnReturnLogoutDelayRunnable)
                        handler.postDelayed(vpnReturnLogoutDelayRunnable, VPN_RETURN_LOGOUT_DELAY_MS)
                    }
                } else {
                    clickPortalLogout()
                }
            } else if (hasVpnFallbackDeadlineExpired()) {
                triggerVpnTimeoutLogoutFallback()
            } else {
                onVpnStateChanged(false)
            }
        }
    } else if (stage == Stage.VERIFY_LOGOUT && !logoutVerifyRunning && !stepLogoutVerified) {
        if (logoutFallbackTriggered || isVpnConnected()) {
            verifyPortalLogout()
        } else if (hasVpnFallbackDeadlineExpired()) {
            triggerVpnTimeoutLogoutFallback()
        } else {
            onVpnStateChanged(false)
        }
    } else if (stage == Stage.CHECK_INTERNET && !netWorkingVerified) {
        if (hasValidatedInternet()) {
            realInternetProbeVerified = true
        }
        if (googlePageLoadedInWebView && realInternetProbeVerified && (isVpnConnected() || logoutFallbackTriggered)) {
            markInternetConnected()
        } else {
            if (!realInternetProbeVerified) {
                startLiveNetWorkingCheck()
            }
            if (!googlePageLoadedInWebView && ::webView.isInitialized) {
                val curUrl = webView.url
                if (isValidGoogleCheckUrl(curUrl)) {
                    verifyCheckInternetPageLoaded(curUrl)
                } else {
                    loadNextNetCheckPage()
                }
            }
        }
    }
}

override fun onPause() {
    isActivityInForeground = false
    VpnAutomationBridge.appInForeground = false
    terminalFeed.appActivityStatus = "APP: ULTRA LOADER [BG]"
    super.onPause()
}

override fun onDestroy() {
    workflowSessionId++
    isActivityInForeground = false
    VpnAutomationBridge.appInForeground = false
    VpnAutomationBridge.disarm()
    secondLoginTimerRunning = false
    floatingMoveAnimator?.cancel()
    floatingMoveAnimator = null
    floatingGlowAnimator?.cancel()
    floatingGlowAnimator = null
    cancelWorkflowCallbacks()
    handler.removeCallbacksAndMessages(null)
    portalExecutor.shutdownNow()
    netCheckExecutor.shutdownNow()
    metadataExecutor.shutdownNow()

    activationPopup?.dismiss()
    flashDialog?.dismiss()
    vpnDialog?.dismiss()
    portalLinkDialog?.dismiss()

    if (wifiPortalReceiverRegistered) {
        try {
            unregisterReceiver(wifiPortalReceiver)
        } catch (_: Exception) {
        }
        wifiPortalReceiverRegistered = false
    }

    if (wifiFallbackTimeoutReceiverRegistered) {
        try {
            unregisterReceiver(vpnFallbackTimeoutReceiver)
        } catch (_: Exception) {
        }
        wifiFallbackTimeoutReceiverRegistered = false
    }

    if (wifiStateReceiverRegistered) {
        try {
            unregisterReceiver(wifiStateReceiver)
        } catch (_: Exception) {
        }
        wifiStateReceiverRegistered = false
    }

    if (systemBatteryReceiverRegistered) {
        try {
            unregisterReceiver(systemBatteryReceiver)
        } catch (_: Exception) {
        }
        systemBatteryReceiverRegistered = false
    }

    if (networkCallbackRegistered) {
        try {
            connectivityManager?.unregisterNetworkCallback(licenseNetworkCallback)
        } catch (_: Exception) {
        }
        networkCallbackRegistered = false
    }

    if (wifiCallbackRegistered) {
        try {
            connectivityManager?.unregisterNetworkCallback(wifiNetworkCallback)
        } catch (_: Exception) {
        }
        wifiCallbackRegistered = false
    }

    if (vpnCallbackRegistered) {
        try {
            connectivityManager?.unregisterNetworkCallback(vpnNetworkCallback)
        } catch (_: Exception) {
        }
        vpnCallbackRegistered = false
    }

    connectivityManager?.let { PortalNetworkHelper.clearProcessNetworkBinding(it) }

    if (::webView.isInitialized) {
        webView.stopLoading()
        webView.destroy()
    }

    super.onDestroy()
}  

private inner class GlobeView(context: Context) : View(context) {

    private val oceanPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val haloPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val rimPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val landFillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = Color.rgb(44, 114, 78)
    }
    private val landStrokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.5f
        strokeJoin = Paint.Join.ROUND
        color = Color.rgb(130, 232, 175)
    }
    private val countryBorderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.1f
        strokeJoin = Paint.Join.ROUND
        strokeCap = Paint.Cap.ROUND
        color = Color.argb(185, 185, 255, 215)
    }
    private val gridPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 0.85f
        color = Color.argb(48, 120, 230, 255)
    }
    private val shinePaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val pulsePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 2.4f
    }

    private val clipPath = Path()
    private val polyPath = Path()
    private val borderPath = Path()
    private val graticulePath = Path()

    private var rotation = 75f
    private var pulsePhase = 0f

    private var hasLocation = false
    private var locationLat = 0.0
    private var locationLon = 0.0
    private var locationLabel = ""
    private var vpnActive = false

    private val axialTiltRad = Math.toRadians(14.0)
    private val cosTilt = kotlin.math.cos(axialTiltRad)
    private val sinTilt = kotlin.math.sin(axialTiltRad)

    // Higher-resolution world continent & major island polygons in (lon, lat) degrees
    private val continents: List<List<Pair<Double, Double>>> = listOf(
        // North America
        listOf(
            -168.0 to 65.5, -162.0 to 70.5, -148.0 to 70.5, -135.0 to 69.5, -120.0 to 72.5,
            -95.0 to 71.5, -80.0 to 67.5, -66.0 to 60.0, -54.0 to 47.0, -64.0 to 44.5,
            -70.5 to 42.0, -75.5 to 35.0, -80.5 to 25.2, -82.5 to 28.0, -89.0 to 30.0,
            -97.0 to 26.0, -96.0 to 19.0, -87.0 to 21.5, -88.0 to 16.0, -83.5 to 14.5,
            -83.0 to 10.0, -78.0 to 8.0, -85.0 to 10.5, -92.5 to 15.0, -105.0 to 20.0,
            -110.0 to 24.0, -114.5 to 31.0, -117.2 to 32.5, -122.5 to 37.8, -124.5 to 43.0,
            -124.7 to 48.5, -136.0 to 58.0, -151.5 to 60.0, -165.0 to 60.0
        ),
        // Cuba & Hispaniola
        listOf(-84.5 to 22.0, -79.0 to 22.5, -74.5 to 20.2, -77.5 to 19.8, -82.5 to 21.6),
        // Greenland
        listOf(
            -52.0 to 60.0, -42.0 to 60.0, -32.0 to 68.0, -21.0 to 72.0, -18.0 to 81.5,
            -35.0 to 83.2, -55.0 to 82.0, -70.0 to 77.0, -56.0 to 68.0
        ),
        // Iceland
        listOf(-24.0 to 65.5, -15.0 to 66.2, -14.0 to 64.2, -22.5 to 63.8),
        // South America
        listOf(
            -78.0 to 9.0, -72.0 to 12.2, -62.0 to 10.5, -52.0 to 4.0, -50.0 to 0.5,
            -35.0 to -5.5, -35.0 to -9.0, -39.0 to -15.0, -41.5 to -22.8, -48.5 to -28.0,
            -53.5 to -33.8, -58.0 to -38.5, -64.0 to -42.5, -67.5 to -54.5, -74.0 to -52.5,
            -74.5 to -44.0, -71.5 to -33.0, -70.5 to -20.0, -77.5 to -12.0, -81.2 to -4.8,
            -79.5 to 1.5
        ),
        // Europe
        listOf(
            -9.5 to 37.0, -9.2 to 43.0, -2.0 to 43.5, -4.8 to 48.4, 2.0 to 51.0,
            7.5 to 54.0, 9.0 to 57.5, 5.2 to 60.5, 12.0 to 66.0, 20.0 to 70.0,
            28.5 to 71.2, 42.0 to 68.0, 58.0 to 68.5, 59.0 to 55.0, 48.0 to 45.5,
            39.0 to 46.5, 34.0 to 44.5, 29.0 to 41.2, 24.0 to 40.5, 23.5 to 37.0,
            19.5 to 40.0, 15.5 to 40.5, 18.2 to 40.2, 14.0 to 44.5, 16.0 to 38.0,
            12.0 to 41.5, 7.5 to 43.8, 3.2 to 42.3, -0.5 to 38.5, -5.5 to 36.0
        ),
        // UK & Ireland
        listOf(-5.5 to 50.1, 1.5 to 51.2, -1.5 to 55.5, -3.0 to 58.6, -6.5 to 57.5, -5.0 to 53.0),
        listOf(-10.2 to 51.6, -6.2 to 52.2, -6.0 to 55.2, -9.5 to 54.4),
        // Africa
        listOf(
            -17.4 to 14.7, -16.0 to 21.0, -13.0 to 28.0, -6.0 to 35.8, 3.0 to 36.8,
            10.5 to 37.2, 12.0 to 33.0, 20.0 to 31.0, 25.2 to 31.8, 32.8 to 31.2,
            36.0 to 24.0, 40.5 to 15.5, 43.5 to 12.5, 51.3 to 11.9, 46.0 to 2.5,
            40.5 to -4.0, 40.2 to -11.0, 35.0 to -19.5, 35.2 to -24.5, 31.0 to -29.5,
            27.5 to -33.5, 18.4 to -34.4, 15.0 to -26.0, 12.0 to -16.0, 12.2 to -6.0,
            9.3 to 4.0, 2.5 to 6.2, -7.5 to 4.5, -13.5 to 8.5, -16.5 to 12.5
        ),
        // Madagascar
        listOf(44.0 to -25.2, 47.2 to -25.0, 50.2 to -15.5, 49.3 to -12.1, 46.5 to -16.0, 43.5 to -21.0),
        // Asia
        listOf(
            26.5 to 40.8, 35.8 to 36.8, 34.8 to 31.5, 39.0 to 21.5, 43.4 to 12.6,
            52.0 to 15.5, 59.8 to 22.4, 56.4 to 26.2, 61.5 to 25.2, 68.5 to 23.6,
            72.8 to 19.0, 77.5 to 8.1, 80.2 to 13.0, 86.0 to 20.0, 90.0 to 22.0,
            92.3 to 20.8, 97.5 to 16.0, 99.0 to 10.0, 103.8 to 1.3, 104.5 to 9.5,
            109.2 to 12.5, 108.0 to 21.0, 114.2 to 22.3, 120.5 to 26.0, 121.8 to 31.2,
            119.5 to 35.0, 122.0 to 37.5, 119.0 to 40.0, 124.5 to 39.8, 126.5 to 35.0,
            129.2 to 35.2, 128.5 to 38.5, 131.8 to 43.0, 138.0 to 47.0, 141.0 to 53.0,
            149.0 to 59.5, 162.0 to 59.5, 178.0 to 66.0, 162.0 to 70.0, 135.0 to 72.5,
            105.0 to 76.5, 80.0 to 73.5, 68.0 to 70.0, 59.0 to 68.5, 59.0 to 55.0,
            48.0 to 45.5, 40.0 to 43.5, 36.0 to 41.8
        ),
        // Sri Lanka
        listOf(79.8 to 9.6, 81.8 to 7.8, 80.7 to 6.0, 79.7 to 7.5),
        // Taiwan
        listOf(120.1 to 22.0, 121.6 to 25.1, 121.9 to 24.8, 120.9 to 22.2),
        // Philippines
        listOf(120.0 to 18.4, 122.4 to 16.5, 124.0 to 12.5, 126.2 to 7.0, 122.0 to 6.8, 121.8 to 13.5, 119.8 to 15.8),
        // Japan
        listOf(130.5 to 31.5, 134.0 to 33.5, 138.0 to 34.8, 140.9 to 36.2, 141.5 to 41.0, 145.5 to 43.8, 141.8 to 45.4, 139.8 to 41.2, 136.5 to 36.8, 131.0 to 34.2),
        // Sumatra / Java
        listOf(95.4 to 5.5, 101.0 to 1.0, 105.8 to -5.8, 114.4 to -8.4, 114.0 to -7.0, 104.0 to -6.0, 98.0 to 1.5),
        // Borneo
        listOf(109.2 to 1.4, 115.2 to 6.2, 118.8 to 5.2, 117.5 to -3.2, 111.0 to -3.3),
        // Papua New Guinea
        listOf(132.0 to -2.0, 141.0 to -2.6, 150.5 to -10.2, 143.0 to -8.8, 135.0 to -4.5),
        // Australia
        listOf(
            114.0 to -22.0, 122.2 to -17.8, 130.8 to -12.4, 136.8 to -12.2, 136.5 to -15.5,
            142.5 to -10.8, 146.5 to -18.5, 153.5 to -27.5, 150.0 to -37.5, 144.8 to -38.4,
            138.5 to -35.5, 135.5 to -34.8, 129.0 to -31.8, 121.8 to -33.9, 115.2 to -34.2,
            114.2 to -27.5
        ),
        // New Zealand
        listOf(172.7 to -34.5, 178.4 to -37.7, 175.2 to -41.5, 168.0 to -46.5, 166.5 to -45.5, 172.5 to -40.8),
        // Antarctica polar cap
        listOf(
            -180.0 to -72.0, -140.0 to -73.0, -100.0 to -72.0, -60.0 to -66.0,
            -20.0 to -70.0, 20.0 to -69.0, 60.0 to -68.0, 100.0 to -67.0,
            140.0 to -67.0, 180.0 to -72.0, 180.0 to -88.0, 120.0 to -88.0,
            60.0 to -88.0, 0.0 to -88.0, -60.0 to -88.0, -120.0 to -88.0,
            -180.0 to -88.0
        )
    )

    // Country political borders rendered across continents (polyline segments in lon, lat)
    private val countryBorders: List<List<Pair<Double, Double>>> = listOf(
        // Bangladesh
        listOf(88.1 to 26.5, 89.8 to 26.2, 92.2 to 25.1, 92.4 to 23.8, 92.3 to 21.0, 91.2 to 22.8, 89.0 to 21.8, 88.2 to 24.5, 88.1 to 26.5),
        // India - Pakistan
        listOf(68.5 to 23.7, 70.8 to 25.5, 73.5 to 28.5, 74.8 to 31.6, 74.2 to 34.5, 77.5 to 35.5),
        // India - Nepal / China / Bhutan / Myanmar
        listOf(77.5 to 35.5, 79.5 to 31.0, 81.0 to 30.2, 88.0 to 27.8, 91.5 to 27.9, 97.2 to 28.2, 95.2 to 25.2, 93.8 to 23.0, 92.3 to 21.0),
        // Nepal box
        listOf(80.2 to 30.0, 88.1 to 27.8, 88.0 to 26.4, 82.5 to 27.6, 80.1 to 28.9, 80.2 to 30.0),
        // Pakistan - Afghanistan - Iran
        listOf(61.5 to 25.2, 62.5 to 29.8, 66.2 to 29.5, 69.5 to 31.8, 71.2 to 35.2, 74.2 to 36.8),
        // China - Russia / Mongolia / Central Asia
        listOf(74.2 to 36.8, 76.0 to 40.5, 80.5 to 44.5, 87.5 to 49.0, 95.0 to 44.0, 108.0 to 42.5, 118.0 to 46.5, 121.0 to 53.0, 134.5 to 48.2, 131.5 to 43.0),
        // Mongolia north border
        listOf(87.5 to 49.0, 99.0 to 51.8, 112.0 to 50.0, 119.5 to 49.5),
        // China - Vietnam / Laos / Myanmar
        listOf(97.2 to 28.2, 98.8 to 24.0, 101.2 to 21.5, 104.5 to 22.8, 108.0 to 21.5),
        // Myanmar / Thailand / Laos / Vietnam / Cambodia / Malaysia
        listOf(97.5 to 16.0, 98.5 to 20.5, 100.5 to 20.3, 103.5 to 19.5, 105.5 to 16.5, 107.6 to 14.5, 105.0 to 10.2),
        listOf(98.3 to 10.5, 100.2 to 6.5, 103.2 to 1.6),
        // Korean peninsula border
        listOf(124.5 to 39.8, 126.2 to 38.0, 128.4 to 38.6),
        // Middle East: Saudi Arabia / Iraq / Iran / Turkey
        listOf(34.8 to 29.5, 39.0 to 32.0, 42.0 to 31.2, 48.0 to 30.0, 56.2 to 25.0, 52.0 to 19.0, 44.0 to 16.8),
        listOf(36.0 to 36.8, 42.3 to 37.2, 44.8 to 39.6, 41.5 to 41.5),
        listOf(44.8 to 39.6, 48.0 to 30.0, 46.0 to 35.0, 42.3 to 37.2),
        listOf(54.0 to 37.5, 61.2 to 36.5, 61.5 to 25.2),
        // Central Asia (Kazakhstan / Russia)
        listOf(48.0 to 46.0, 52.0 to 51.0, 62.0 to 54.0, 74.0 to 54.5, 86.0 to 49.5),
        // Europe: Portugal / Spain / France / Germany / Italy / Poland / Ukraine / Nordics
        listOf(-7.5 to 37.2, -6.8 to 41.8),
        listOf(-1.8 to 43.3, 3.2 to 42.4),
        listOf(2.5 to 51.0, 6.2 to 49.5, 7.6 to 47.6, 10.5 to 46.8, 13.8 to 45.6),
        listOf(6.2 to 49.5, 8.6 to 54.8, 14.2 to 53.9, 14.8 to 50.8, 12.1 to 47.7, 7.6 to 47.6),
        listOf(14.2 to 53.9, 19.8 to 54.4, 23.6 to 52.5, 22.8 to 49.1, 18.8 to 49.5, 14.8 to 50.8),
        listOf(23.6 to 52.5, 32.0 to 52.2, 39.8 to 49.5, 38.0 to 47.0, 29.5 to 45.2, 23.5 to 48.2, 22.8 to 49.1),
        listOf(11.2 to 59.0, 15.0 to 65.0, 20.5 to 69.0, 24.0 to 66.0, 29.5 to 69.5, 28.0 to 60.5),
        // Africa: Morocco / Algeria / Libya / Egypt / Sudan / Ethiopia / Nigeria / DRC / South Africa
        listOf(-13.0 to 27.7, -8.5 to 27.6, -2.0 to 35.1),
        listOf(10.5 to 37.2, 9.5 to 30.2, 12.0 to 23.5, 4.0 to 19.0, -5.0 to 25.0, -8.5 to 27.6),
        listOf(25.2 to 31.8, 25.0 to 22.0, 36.8 to 22.0),
        listOf(22.0 to 22.0, 24.0 to 16.0, 26.0 to 10.0, 34.5 to 9.5, 36.8 to 15.0, 38.5 to 17.5),
        listOf(34.5 to 9.5, 33.5 to 4.5, 41.0 to 4.0, 48.0 to 8.0, 43.0 to 11.5, 38.5 to 14.5),
        listOf(2.8 to 6.5, 3.8 to 13.8, 13.5 to 13.0, 12.0 to 8.0, 8.6 to 4.5),
        listOf(12.2 to -6.0, 17.5 to -1.5, 27.0 to 4.2, 30.8 to 1.0, 29.0 to -8.5, 22.0 to -11.0, 16.0 to -8.0),
        listOf(15.2 to -28.8, 20.0 to -26.5, 25.5 to -25.5, 31.5 to -22.5, 32.8 to -26.8),
        // Americas: Canada / USA / Mexico
        listOf(-141.0 to 69.5, -141.0 to 60.3),
        listOf(-123.0 to 49.0, -95.1 to 49.0, -84.0 to 46.5, -75.0 to 45.0, -67.0 to 47.0),
        listOf(-117.1 to 32.5, -106.5 to 31.8, -101.0 to 29.8, -97.1 to 26.0),
        // South America: Brazil / Colombia / Peru / Argentina / Chile
        listOf(-70.0 to 1.5, -60.0 to 5.0, -52.0 to 4.0, -57.5 to -17.5, -54.0 to -25.5, -53.5 to -33.8),
        listOf(-77.5 to 8.0, -70.0 to 1.5, -67.0 to 6.0, -71.5 to 12.0),
        listOf(-81.2 to -4.8, -70.0 to -2.0, -69.5 to -18.0),
        listOf(-68.5 to -54.5, -71.5 to -42.0, -70.0 to -33.0, -67.0 to -22.5, -58.0 to -25.0, -53.8 to -27.5)
    )

    fun setLiveLocation(
        available: Boolean,
        lat: Double,
        lon: Double,
        label: String,
        vpnConnected: Boolean
    ) {
        hasLocation = available
        locationLat = lat
        locationLon = lon
        locationLabel = label
        vpnActive = vpnConnected
        if (available) {
            // Smoothly bring the newly connected location into front view
            rotation = (lon.toFloat() - 12f + 360f) % 360f
        }
        invalidate()
    }

    private fun projectPoint(
        lonDeg: Double,
        latDeg: Double,
        viewLonDeg: Double
    ): Triple<Float, Float, Float> {
        var relLon = (lonDeg - viewLonDeg) % 360.0
        if (relLon > 180.0) relLon -= 360.0
        if (relLon < -180.0) relLon += 360.0

        val latRad = Math.toRadians(latDeg)
        val lonRad = Math.toRadians(relLon)
        val cosLat = kotlin.math.cos(latRad)

        val x0 = cosLat * kotlin.math.sin(lonRad)
        val y0 = kotlin.math.sin(latRad)
        val z0 = cosLat * kotlin.math.cos(lonRad)

        val yRot = y0 * cosTilt - z0 * sinTilt
        val zRot = z0 * cosTilt + y0 * sinTilt

        return Triple(x0.toFloat(), yRot.toFloat(), zRot.toFloat())
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)

        if (width <= 0 || height <= 0) return

        val cx = width / 2f
        val cy = height / 2f
        val radius = minOf(width, height) * 0.47f

        rotation = (rotation + 0.85f) % 360f
        pulsePhase = (pulsePhase + 0.055f) % 1f

        val viewLon = rotation.toDouble()

        // Outer atmospheric halo
        haloPaint.shader = RadialGradient(
            cx,
            cy,
            radius * 1.15f,
            intArrayOf(
                Color.argb(95, 0, 210, 255),
                Color.argb(30, 0, 180, 255),
                Color.TRANSPARENT
            ),
            floatArrayOf(0.82f, 0.94f, 1f),
            Shader.TileMode.CLAMP
        )
        canvas.drawCircle(cx, cy, radius * 1.14f, haloPaint)

        // Earth Ocean Sphere
        oceanPaint.style = Paint.Style.FILL
        oceanPaint.shader = RadialGradient(
            cx - radius * 0.35f,
            cy - radius * 0.35f,
            radius * 1.5f,
            intArrayOf(
                Color.rgb(22, 108, 198),
                Color.rgb(9, 48, 114),
                Color.rgb(2, 14, 42)
            ),
            null,
            Shader.TileMode.CLAMP
        )
        canvas.drawCircle(cx, cy, radius, oceanPaint)
        oceanPaint.shader = null

        // Clip interior to globe circle
        canvas.save()
        clipPath.reset()
        clipPath.addCircle(cx, cy, radius, Path.Direction.CW)
        canvas.clipPath(clipPath)

        // Finer latitude/longitude graticule (every 30 deg)
        for (lat in listOf(-60.0, -30.0, 0.0, 30.0, 60.0)) {
            graticulePath.reset()
            var started = false
            var lon = -180.0
            while (lon <= 180.0) {
                val (px, py, pz) = projectPoint(lon, lat, viewLon)
                if (pz >= -0.02f) {
                    val sx = cx + px * radius
                    val sy = cy - py * radius
                    if (!started) {
                        graticulePath.moveTo(sx, sy)
                        started = true
                    } else {
                        graticulePath.lineTo(sx, sy)
                    }
                } else {
                    started = false
                }
                lon += 8.0
            }
            canvas.drawPath(graticulePath, gridPaint)
        }

        for (lonLine in 0 until 360 step 30) {
            graticulePath.reset()
            var started = false
            var lat = -85.0
            while (lat <= 85.0) {
                val (px, py, pz) = projectPoint(lonLine.toDouble(), lat, viewLon)
                if (pz >= -0.02f) {
                    val sx = cx + px * radius
                    val sy = cy - py * radius
                    if (!started) {
                        graticulePath.moveTo(sx, sy)
                        started = true
                    } else {
                        graticulePath.lineTo(sx, sy)
                    }
                } else {
                    started = false
                }
                lat += 8.0
            }
            canvas.drawPath(graticulePath, gridPaint)
        }

        // Draw detailed World Continents & Islands
        for (poly in continents) {
            var anyFront = false
            val projected = ArrayList<Triple<Float, Float, Float>>(poly.size)

            for ((lon, lat) in poly) {
                val pt = projectPoint(lon, lat, viewLon)
                if (pt.third >= -0.04f) {
                    anyFront = true
                }
                projected.add(pt)
            }

            if (!anyFront) continue

            polyPath.reset()
            var first = true

            for ((px, py, pz) in projected) {
                var fx = px
                var fy = py
                if (pz < 0f) {
                    val len = kotlin.math.hypot(fx.toDouble(), fy.toDouble()).toFloat()
                    if (len > 0.0001f) {
                        fx /= len
                        fy /= len
                    }
                }
                val sx = cx + fx * radius
                val sy = cy - fy * radius
                if (first) {
                    polyPath.moveTo(sx, sy)
                    first = false
                } else {
                    polyPath.lineTo(sx, sy)
                }
            }
            polyPath.close()

            canvas.drawPath(polyPath, landFillPaint)
            canvas.drawPath(polyPath, landStrokePaint)
        }

        // Draw Country Political Borders over visible hemisphere
        for (border in countryBorders) {
            borderPath.reset()
            var started = false
            var prevPt: Triple<Float, Float, Float>? = null

            for ((lon, lat) in border) {
                val pt = projectPoint(lon, lat, viewLon)
                val (px, py, pz) = pt
                if (pz >= -0.02f) {
                    if (!started && prevPt != null && prevPt.third < -0.02f) {
                        val t = (-0.02f - prevPt.third) / (pz - prevPt.third)
                        val hx = prevPt.first + (px - prevPt.first) * t
                        val hy = prevPt.second + (py - prevPt.second) * t
                        borderPath.moveTo(cx + hx * radius, cy - hy * radius)
                        started = true
                    }
                    val sx = cx + px * radius
                    val sy = cy - py * radius
                    if (!started) {
                        borderPath.moveTo(sx, sy)
                        started = true
                    } else {
                        borderPath.lineTo(sx, sy)
                    }
                } else if (started && prevPt != null) {
                    val t = (-0.02f - prevPt.third) / (pz - prevPt.third)
                    val hx = prevPt.first + (px - prevPt.first) * t
                    val hy = prevPt.second + (py - prevPt.second) * t
                    borderPath.lineTo(cx + hx * radius, cy - hy * radius)
                    started = false
                } else {
                    started = false
                }
                prevPt = pt
            }
            canvas.drawPath(borderPath, countryBorderPaint)
        }

        // Specular sunlight highlight
        shinePaint.shader = RadialGradient(
            cx - radius * 0.38f,
            cy - radius * 0.38f,
            radius * 0.95f,
            intArrayOf(
                Color.argb(50, 255, 255, 255),
                Color.TRANSPARENT
            ),
            null,
            Shader.TileMode.CLAMP
        )
        canvas.drawCircle(cx, cy, radius, shinePaint)

        canvas.restore()

        // Outer neon rim
        rimPaint.style = Paint.Style.STROKE
        rimPaint.strokeWidth = 2.2f
        rimPaint.color = cyan
        canvas.drawCircle(cx, cy, radius, rimPaint)

        // Live Connected IP Location Red Dot Only (no rotating location text badge)
        val vpnNow = isVpnConnected() || vpnActive
        val pinColor = Color.rgb(255, 45, 65)
        if (hasLocation) {
            val (px, py, pz) = projectPoint(locationLon, locationLat, viewLon)
            if (pz >= 0f) {
                val mx = cx + px * radius
                val my = cy - py * radius

                val pulseRadius = (6f + pulsePhase * 16f) * (resources.displayMetrics.density / 2.5f).coerceAtLeast(1f)
                pulsePaint.color = Color.argb(
                    ((1f - pulsePhase) * 230).toInt().coerceIn(0, 255),
                    Color.red(pinColor),
                    Color.green(pinColor),
                    Color.blue(pinColor)
                )
                canvas.drawCircle(mx, my, pulseRadius, pulsePaint)

                dotPaint.color = Color.argb(115, Color.red(pinColor), Color.green(pinColor), Color.blue(pinColor))
                canvas.drawCircle(mx, my, 10.5f, dotPaint)

                dotPaint.color = Color.WHITE
                canvas.drawCircle(mx, my, 6.0f, dotPaint)

                dotPaint.color = pinColor
                canvas.drawCircle(mx, my, 4.4f, dotPaint)
            }
        } else if (vpnNow) {
            val (px, py, pz) = projectPoint(40.0, 22.0, viewLon)
            if (pz >= 0f) {
                val mx = cx + px * radius
                val my = cy - py * radius
                dotPaint.color = Color.argb(115, Color.red(pinColor), Color.green(pinColor), Color.blue(pinColor))
                canvas.drawCircle(mx, my, 9.5f, dotPaint)
                dotPaint.color = pinColor
                canvas.drawCircle(mx, my, 4.5f, dotPaint)
            }
        }
    }
}

private inner class LiveTrafficGraphView(context: Context) : View(context) {

    private val maxSamples = 60
    private val rxSamples = ArrayList<Long>(maxSamples)
    private val txSamples = ArrayList<Long>(maxSamples)

    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = Color.rgb(4, 13, 28)
    }
    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.5f
        color = Color.rgb(18, 78, 108)
    }
    private val gridPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1f
        color = Color.argb(55, 0, 225, 255)
    }
    private val axisTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.argb(185, 175, 225, 245)
    }
    private val rxLinePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 3f
        strokeJoin = Paint.Join.ROUND
        strokeCap = Paint.Cap.ROUND
        color = green
    }
    private val txLinePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 2.4f
        strokeJoin = Paint.Join.ROUND
        strokeCap = Paint.Cap.ROUND
        color = cyan
    }
    private val rxFillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }
    private val txFillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }
    private val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    private val rxLinePath = Path()
    private val rxFillPath = Path()
    private val txLinePath = Path()
    private val txFillPath = Path()

    fun addSample(rxBps: Long, txBps: Long) {
        if (rxSamples.size >= maxSamples) rxSamples.removeAt(0)
        if (txSamples.size >= maxSamples) txSamples.removeAt(0)
        rxSamples.add(rxBps.coerceAtLeast(0L))
        txSamples.add(txBps.coerceAtLeast(0L))
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 0) return

        val density = resources.displayMetrics.density
        val padLeft = 56f * density / 2.5f
        val padRight = 10f * density
        val padTop = 22f * density
        val padBottom = 18f * density

        val chartRect = RectF(0f, 0f, width.toFloat(), height.toFloat())
        canvas.drawRoundRect(chartRect, 14f, 14f, bgPaint)
        canvas.drawRoundRect(chartRect, 14f, 14f, borderPaint)

        val graphLeft = padLeft.coerceAtLeast(18f * density)
        val graphRight = (width - padRight).coerceAtLeast(graphLeft + 20f)
        val graphTop = padTop
        val graphBottom = (height - padBottom).coerceAtLeast(graphTop + 20f)
        val graphW = graphRight - graphLeft
        val graphH = graphBottom - graphTop

        // Compute dynamic Y scale (minimum 10 KB/s so small spikes stay clean)
        val rawMax = maxOf(
            rxSamples.maxOrNull() ?: 0L,
            txSamples.maxOrNull() ?: 0L,
            10L * 1024L
        )
        val maxVal = (rawMax * 1.15).toLong().coerceAtLeast(10L * 1024L)

        axisTextPaint.textSize = 8.5f * density
        axisTextPaint.textAlign = Paint.Align.LEFT

        // Horizontal grid & Y-axis labels
        for (step in 0..3) {
            val frac = step / 3f
            val y = graphBottom - frac * graphH
            canvas.drawLine(graphLeft, y, graphRight, y, gridPaint)

            val labelVal = (maxVal * frac).toLong()
            val labelText = "${formatSize(labelVal)}/s"
            canvas.drawText(labelText, 6f * density, y - 2f * density, axisTextPaint)
        }

        // Vertical time gridlines
        for (col in 1..4) {
            val x = graphLeft + (col / 5f) * graphW
            canvas.drawLine(x, graphTop, x, graphBottom, gridPaint)
        }

        // Legend header
        axisTextPaint.textAlign = Paint.Align.RIGHT
        axisTextPaint.color = green
        canvas.drawText("● DL (RX)", graphRight - 66f * density, 13f * density, axisTextPaint)
        axisTextPaint.color = cyan
        canvas.drawText("● UL (TX)", graphRight - 4f * density, 13f * density, axisTextPaint)
        axisTextPaint.color = Color.argb(185, 175, 225, 245)
        axisTextPaint.textAlign = Paint.Align.LEFT
        canvas.drawText("-60s", graphLeft, height - 4f * density, axisTextPaint)
        axisTextPaint.textAlign = Paint.Align.RIGHT
        canvas.drawText("LIVE", graphRight, height - 4f * density, axisTextPaint)

        if (rxSamples.isEmpty()) return

        rxFillPaint.shader = LinearGradient(
            0f, graphTop, 0f, graphBottom,
            Color.argb(95, 0, 235, 145),
            Color.argb(5, 0, 235, 145),
            Shader.TileMode.CLAMP
        )
        txFillPaint.shader = LinearGradient(
            0f, graphTop, 0f, graphBottom,
            Color.argb(80, 0, 225, 255),
            Color.argb(5, 0, 225, 255),
            Shader.TileMode.CLAMP
        )

        fun buildSeriesPaths(
            samples: List<Long>,
            linePath: Path,
            fillPath: Path
        ): Pair<Float, Float> {
            linePath.reset()
            fillPath.reset()

            val count = samples.size
            val startIndex = maxSamples - count
            var lastX = graphLeft
            var lastY = graphBottom

            for (i in samples.indices) {
                val x = graphLeft + ((startIndex + i).toFloat() / (maxSamples - 1).coerceAtLeast(1)) * graphW
                val norm = (samples[i].toFloat() / maxVal.toFloat()).coerceIn(0f, 1f)
                val y = graphBottom - norm * graphH

                if (i == 0) {
                    linePath.moveTo(x, y)
                    fillPath.moveTo(x, graphBottom)
                    fillPath.lineTo(x, y)
                } else {
                    val prevX = lastX
                    val midX = (prevX + x) / 2f
                    linePath.cubicTo(midX, lastY, midX, y, x, y)
                    fillPath.cubicTo(midX, lastY, midX, y, x, y)
                }
                lastX = x
                lastY = y
            }

            fillPath.lineTo(lastX, graphBottom)
            fillPath.close()
            return Pair(lastX, lastY)
        }

        val (rxEndX, rxEndY) = buildSeriesPaths(rxSamples, rxLinePath, rxFillPath)
        val (txEndX, txEndY) = buildSeriesPaths(txSamples, txLinePath, txFillPath)

        canvas.drawPath(rxFillPath, rxFillPaint)
        canvas.drawPath(txFillPath, txFillPaint)
        canvas.drawPath(rxLinePath, rxLinePaint)
        canvas.drawPath(txLinePath, txLinePaint)

        // Glowing live head dots
        dotPaint.color = Color.argb(110, 0, 235, 145)
        canvas.drawCircle(rxEndX, rxEndY, 7f, dotPaint)
        dotPaint.color = green
        canvas.drawCircle(rxEndX, rxEndY, 3.8f, dotPaint)

        dotPaint.color = Color.argb(110, 0, 225, 255)
        canvas.drawCircle(txEndX, txEndY, 6f, dotPaint)
        dotPaint.color = cyan
        canvas.drawCircle(txEndX, txEndY, 3.2f, dotPaint)
    }
}

private inner class CyberRadarView(context: Context) : View(context) {

    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }
    private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.4f
        color = Color.argb(95, 0, 225, 255)
    }
    private val tickPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.7f
        color = Color.argb(150, 0, 225, 255)
    }
    private val sweepPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }
    private val arcBgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        color = Color.argb(40, 255, 255, 255)
    }
    private val arcPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val blipPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }
    private val corePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = Color.rgb(6, 20, 40)
    }
    private val coreTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textAlign = Paint.Align.CENTER
        typeface = Typeface.DEFAULT_BOLD
    }

    private var sweepAngle = 0f
    private var pulseWave = 0f
    private var rxLevel = 0.08f
    private var txLevel = 0.05f
    private var targetRxLevel = 0.08f
    private var targetTxLevel = 0.05f
    private var vpnShield = false

    fun updateTelemetry(rxBps: Long, txBps: Long, vpnConnected: Boolean) {
        vpnShield = vpnConnected
        targetRxLevel = if (rxBps <= 0L) 0.06f else {
            (kotlin.math.log10((rxBps + 1).toDouble()).toFloat() / 6.5f).coerceIn(0.12f, 1f)
        }
        targetTxLevel = if (txBps <= 0L) 0.05f else {
            (kotlin.math.log10((txBps + 1).toDouble()).toFloat() / 6.5f).coerceIn(0.10f, 1f)
        }
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 0) return

        val density = resources.displayMetrics.density
        val cx = width / 2f
        val cy = height / 2f
        val maxR = minOf(width, height) * 0.475f
        val innerR = maxR * 0.84f

        sweepAngle = (sweepAngle + 3.8f) % 360f
        pulseWave = (pulseWave + 0.035f) % 1f
        rxLevel += (targetRxLevel - rxLevel) * 0.18f
        txLevel += (targetTxLevel - txLevel) * 0.18f

        val accent = if (vpnShield) green else cyan

        // Radar scope background glow
        bgPaint.shader = RadialGradient(
            cx,
            cy,
            innerR,
            intArrayOf(
                Color.argb(45, Color.red(accent), Color.green(accent), Color.blue(accent)),
                Color.rgb(4, 15, 32)
            ),
            null,
            Shader.TileMode.CLAMP
        )
        canvas.drawCircle(cx, cy, innerR, bgPaint)
        bgPaint.shader = null

        // Concentric radar rings & crosshairs
        for (factor in listOf(0.35f, 0.65f, 1f)) {
            canvas.drawCircle(cx, cy, innerR * factor, ringPaint)
        }
        canvas.drawLine(cx - innerR, cy, cx + innerR, cy, ringPaint)
        canvas.drawLine(cx, cy - innerR, cx, cy + innerR, ringPaint)

        // Outer compass ticks
        for (deg in 0 until 360 step 30) {
            val rad = Math.toRadians(deg.toDouble())
            val r1 = maxR * 0.86f
            val r2 = maxR * 0.92f
            canvas.drawLine(
                cx + (r1 * kotlin.math.cos(rad)).toFloat(),
                cy + (r1 * kotlin.math.sin(rad)).toFloat(),
                cx + (r2 * kotlin.math.cos(rad)).toFloat(),
                cy + (r2 * kotlin.math.sin(rad)).toFloat(),
                tickPaint
            )
        }

        // Rotating radar sweep beam
        val sweepMatrix = Matrix().apply {
            setRotate(sweepAngle, cx, cy)
        }
        val sweepShader = SweepGradient(
            cx,
            cy,
            intArrayOf(
                Color.TRANSPARENT,
                Color.TRANSPARENT,
                Color.argb(150, Color.red(accent), Color.green(accent), Color.blue(accent))
            ),
            floatArrayOf(0f, 0.72f, 1f)
        )
        sweepShader.setLocalMatrix(sweepMatrix)
        sweepPaint.shader = sweepShader
        canvas.drawCircle(cx, cy, innerR, sweepPaint)
        sweepPaint.shader = null

        // Expanding sonar pulse ring
        val waveRadius = innerR * pulseWave
        val waveAlpha = ((1f - pulseWave) * 165).toInt().coerceIn(0, 255)
        ringPaint.color = Color.argb(waveAlpha, Color.red(accent), Color.green(accent), Color.blue(accent))
        canvas.drawCircle(cx, cy, waveRadius, ringPaint)
        ringPaint.color = Color.argb(95, 0, 225, 255)

        // Blips on radar
        val blips = listOf(
            35.0 to 0.55f,
            155.0 to 0.72f,
            265.0 to 0.45f
        )
        for ((angleDeg, distFrac) in blips) {
            val diff = ((sweepAngle - angleDeg.toFloat()) + 360f) % 360f
            val blipAlpha = if (diff < 95f) ((1f - diff / 95f) * 235).toInt() else 35
            val rad = Math.toRadians(angleDeg)
            val bx = cx + (innerR * distFrac * kotlin.math.cos(rad)).toFloat()
            val by = cy + (innerR * distFrac * kotlin.math.sin(rad)).toFloat()
            blipPaint.color = Color.argb(blipAlpha, Color.red(accent), Color.green(accent), Color.blue(accent))
            canvas.drawCircle(bx, by, 3.4f * density, blipPaint)
        }

        // Outer Download & Upload live activity gauge arcs
        val gaugeStroke = 3.5f * density
        arcBgPaint.strokeWidth = gaugeStroke
        arcPaint.strokeWidth = gaugeStroke

        val outerRect = RectF(cx - maxR, cy - maxR, cx + maxR, cy + maxR)
        canvas.drawArc(outerRect, -165f, 150f, false, arcBgPaint)
        arcPaint.color = green
        canvas.drawArc(outerRect, -165f, 150f * rxLevel, false, arcPaint)

        canvas.drawArc(outerRect, 15f, 150f, false, arcBgPaint)
        arcPaint.color = cyan
        canvas.drawArc(outerRect, 15f, 150f * txLevel, false, arcPaint)

        // Center shield core badge
        val coreR = innerR * 0.34f
        canvas.drawCircle(cx, cy, coreR, corePaint)
        ringPaint.color = accent
        canvas.drawCircle(cx, cy, coreR, ringPaint)
        ringPaint.color = Color.argb(95, 0, 225, 255)

        coreTextPaint.color = accent
        coreTextPaint.textSize = 9.0f * density
        val coreLabel = if (vpnShield) "VPN" else "NET"
        val fm = coreTextPaint.fontMetrics
        val textY = cy - (fm.ascent + fm.descent) / 2f
        canvas.drawText(coreLabel, cx, textY, coreTextPaint)
    }
}

private inner class HackingTerminalView(context: Context) : View(context) {

    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = Color.rgb(3, 10, 22)
    }
    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.2f
        color = Color.argb(125, 0, 235, 145)
    }
    private val scanlinePaint = Paint().apply {
        style = Paint.Style.STROKE
        strokeWidth = 1f
        color = Color.argb(22, 0, 255, 170)
    }
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = Typeface.MONOSPACE
    }

    private val visibleLines = ArrayDeque<Pair<String, Int>>()
    private var currentCommand = ""
    private var currentColor = cyan
    private var typedLength = 0
    private var tickCounter = 0

    init {
        for (line in terminalFeed.getSeedLines()) {
            visibleLines.addLast(line)
        }
        val first = terminalFeed.nextLine()
        currentCommand = first.first
        currentColor = first.second
    }

    fun updateLiveTelemetry(rxBps: Long, txBps: Long, vpn: Boolean, connected: Boolean) {
        terminalFeed.rxSpeedBps = rxBps
        terminalFeed.txSpeedBps = txBps
        terminalFeed.vpnConnected = vpn
        if (connected) {
            terminalFeed.internetValidated = true
        }
    }

    private fun drawFittedLine(canvas: Canvas, text: String, x: Float, y: Float, maxW: Float, baseSizePx: Float, color: Int) {
        textPaint.color = color
        textPaint.textSize = baseSizePx
        val measured = textPaint.measureText(text)
        if (measured > maxW && maxW > 0f) {
            val scaled = (baseSizePx * (maxW / measured)).coerceAtLeast(baseSizePx * 0.72f)
            textPaint.textSize = scaled
        }
        var displayText = text
        while (displayText.length > 4 && textPaint.measureText(displayText) > maxW && maxW > 0f) {
            displayText = displayText.dropLast(4) + "..."
        }
        canvas.drawText(displayText, x, y, textPaint)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 0) return

        val d = resources.displayMetrics.density
        val rect = RectF(1f, 1f, width - 1f, height - 1f)
        canvas.drawRoundRect(rect, 8f * d, 8f * d, bgPaint)
        canvas.drawRoundRect(rect, 8f * d, 8f * d, borderPaint)

        // Subtle CRT cyber scanlines
        var sy = 3f * d
        while (sy < height - 2f * d) {
            canvas.drawLine(3f * d, sy, width - 3f * d, sy, scanlinePaint)
            sy += 3f * d
        }

        tickCounter++
        if (tickCounter % 2 == 0) {
            if (typedLength < currentCommand.length) {
                typedLength = (typedLength + 2).coerceAtMost(currentCommand.length)
            } else if (tickCounter % 10 == 0 || terminalFeed.pendingEventCount() > 0) {
                if (visibleLines.size >= 4) visibleLines.removeFirst()
                visibleLines.addLast(currentCommand to currentColor)
                val next = terminalFeed.nextLine()
                currentCommand = next.first
                currentColor = next.second
                typedLength = 0
            }
        }

        val baseSizePx = 7.4f * d
        val lineHeight = 10.2f * d
        val padX = 6f * d
        val availWidth = (width - padX * 2f).coerceAtLeast(10f)
        var drawY = 11.5f * d

        for ((line, lineColor) in visibleLines) {
            if (drawY > height - lineHeight - 2f * d) break
            drawFittedLine(canvas, line, padX, drawY, availWidth, baseSizePx, lineColor)
            drawY += lineHeight
        }

        val cursor = if ((tickCounter / 6) % 2 == 0) "_" else ""
        val partial = currentCommand.substring(0, typedLength.coerceAtMost(currentCommand.length))
        drawFittedLine(
            canvas,
            partial + cursor,
            padX,
            drawY.coerceAtMost(height - 4f * d),
            availWidth,
            baseSizePx,
            if (currentColor == red) red else green
        )
    }
}
}