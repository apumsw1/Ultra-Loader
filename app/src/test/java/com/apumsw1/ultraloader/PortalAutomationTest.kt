package com.apumsw1.ultraloader

import android.app.Notification
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.ResolveInfo
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.NetworkInfo
import android.net.Uri
import android.net.wifi.WifiInfo
import android.net.wifi.WifiManager
import android.os.Looper
import android.os.SystemClock
import android.os.UserHandle
import android.provider.Settings
import android.service.notification.StatusBarNotification
import android.text.SpannableString
import android.text.Spanned
import android.text.style.URLSpan
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.test.core.app.ApplicationProvider
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowNetwork
import org.robolectric.shadows.ShadowNetworkCapabilities
import org.robolectric.shadows.ShadowNetworkInfo
import org.robolectric.shadows.ShadowSystemClock
import java.lang.reflect.Field
import java.lang.reflect.Method
import java.time.Duration

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class PortalAutomationTest {

    private lateinit var context: Context

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        WifiNotificationListener.clearSessionState(context)
        NetworkStatusManager.updateCaptivePortalState(false, null)
        NetworkStatusManager.updateVpnConnectionState(false)
    }

    @After
    fun tearDown() {
        VpnAutomationBridge.disarm()
        VpnAutomationBridge.resetFallbackState()
        VpnAutomationBridge.appInForeground = false
        WifiNotificationListener.clearSessionState(context)
        NetworkStatusManager.updateCaptivePortalState(false, null)
        NetworkStatusManager.updateVpnConnectionState(false)
    }

    @Test
    fun portalUrlFilterRejectsMozillaAndConnectivityCheckUrls() {
        val rejectedUrls = listOf(
            "http://detectportal.firefox.com/canonical.html",
            "https://detectportal.firefox.com/success.txt",
            "https://www.mozilla.org/en-US/",
            "http://connectivitycheck.gstatic.com/generate_24",
            "https://connectivitycheck.android.com/generate_24",
            "http://connectivitycheck.google.com/generate_24",
            "http://clients3.google.com/generate_204",
            "https://www.google.com/",
            "https://google.com/generate_24",
            "http://captive.apple.com/hotspot-detect.html",
            "https://www.apple.com/library/test/success.html",
            "http://www.msftconnecttest.com/connecttest.txt",
            "http://www.msftncsi.com/ncsi.txt",
            "http://schemas.android.com/apk/res/android",
            "javascript:void(0)",
            ""
        )

        for (url in rejectedUrls) {
            assertFalse(
                "Expected URL to be rejected as portal URL: $url",
                PortalNetworkHelper.isUsablePortalUrl(url)
            )
        }

        val acceptedPortalUrls = listOf(
            "http://172.16.0.1/login",
            "https://wifi.airport-portal.net:8443/portal/auth?session=abc",
            "http://hotspot.local/status?dst=http://example.com"
        )

        for (url in acceptedPortalUrls) {
            assertTrue(
                "Expected genuine captive portal URL to be accepted: $url",
                PortalNetworkHelper.isUsablePortalUrl(url)
            )
        }
    }

    @Test
    fun notificationSessionStorageIgnoresBrowserAndConnectivityUrls() {
        WifiNotificationListener.markSessionCaptured(
            context,
            "http://detectportal.firefox.com/canonical.html",
            WifiNotificationListener.TYPE_PORTAL_LOGIN
        )
        assertNull(WifiNotificationListener.getSessionCapturedPortal(context))

        WifiNotificationListener.markSessionCaptured(
            context,
            "http://connectivitycheck.gstatic.com/generate_24",
            WifiNotificationListener.TYPE_VIEW_WEBSITE
        )
        assertNull(WifiNotificationListener.getSessionCapturedPortal(context))

        WifiNotificationListener.markSessionCaptured(
            context,
            "https://portal.example-wifi.net/login",
            WifiNotificationListener.TYPE_VIEW_WEBSITE
        )
        val saved = WifiNotificationListener.getSessionCapturedPortal(context)
        assertNotNull(saved)
        assertEquals("https://portal.example-wifi.net/login", saved?.first)
        assertEquals(WifiNotificationListener.TYPE_VIEW_WEBSITE, saved?.second)
    }

    @Test
    fun connectedTapToViewWebsiteCapturesOriginalUrlFromSpannedNotification() {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val shadowCm = shadowOf(cm)
        val wifiNetwork = ShadowNetwork.newInstance(101)
        @Suppress("DEPRECATION")
        val wifiInfo = ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED,
            ConnectivityManager.TYPE_WIFI,
            0,
            true,
            NetworkInfo.State.CONNECTED
        )
        val wifiCaps = ShadowNetworkCapabilities.newInstance()
        shadowOf(wifiCaps).addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
        shadowCm.addNetwork(wifiNetwork, wifiInfo)
        shadowCm.setNetworkCapabilities(wifiNetwork, wifiCaps)

        val listener = Robolectric.buildService(WifiNotificationListener::class.java).create().get()

        val spannedText = SpannableString("Tap to view website").apply {
            setSpan(
                URLSpan("https://wifi.realportal.example/welcome?id=42"),
                0,
                length,
                Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
            )
        }

        val notification = Notification.Builder(context)
            .setContentTitle("Connected")
            .setContentText(spannedText)
            .build()

        val sbn = StatusBarNotification(
            "com.android.networkstack",
            "com.android.networkstack",
            1,
            "captive_tag",
            1000,
            0,
            0,
            notification,
            UserHandle.getUserHandleForUid(1000),
            System.currentTimeMillis()
        )

        listener.onNotificationPosted(sbn)

        val captured = WifiNotificationListener.getSessionCapturedPortal(context)
        assertNotNull("Expected portal URL to be captured from Wi-Fi notification", captured)
        assertEquals("https://wifi.realportal.example/welcome?id=42", captured?.first)
        assertEquals(WifiNotificationListener.TYPE_VIEW_WEBSITE, captured?.second)
    }

    @Test
    fun mainActivityInitialStatusHiddenStatusesHiddenBrowserAndFloatingSuccessBanner() {
        val controller = Robolectric.buildActivity(MainActivity::class.java)
        val activity = controller.create().get()

        // Invoke createScreen() directly so UI state is initialized without requiring AndroidKeyStore TEE.
        callPrivateMethod(activity, "createScreen")

        val statusView = getPrivateField<TextView>(activity, "status")

        // Requirement 11: Strict two-state connection status UI starts with PLEASE WAIT TO CONNECT
        assertEquals("● PLEASE WAIT TO CONNECT", statusView.text.toString())

        callPrivateMethod(activity, "workflowStatus", arrayOf(String::class.java), "SYSTEM READY")
        assertEquals("● PLEASE WAIT TO CONNECT", statusView.text.toString())

        callPrivateMethod(activity, "workflowStatus", arrayOf(String::class.java), "ACTIVATION KEY VERIFIED")
        assertEquals("● PLEASE WAIT TO CONNECT", statusView.text.toString())

        // Requirement 5 & 10: Hide Login and Logout status messages from visible UI
        val hiddenStatuses = listOf(
            "LOGIN IN PROGRESS",
            "LOGOUT IN PROGRESS",
            "LOGIN PAGE OPENING",
            "LOGOUT PAGE DETECTED",
            "Login",
            "Logout",
            "Login Detected",
            "Logout Detected",
            "Login Successful",
            "Logout Successful",
            "Detected Login",
            "Detected Logout",
            "Login Page Opening",
            "Logout Page Detecting",
            "PORTAL LOGIN VERIFIED — DETECTING LOGOUT",
            "PORTAL LOGOUT SUCCESS"
        )
        for (hidden in hiddenStatuses) {
            callPrivateMethod(activity, "workflowStatus", arrayOf(String::class.java), hidden)
            assertEquals("Hidden status '$hidden' leaked into UI", "● PLEASE WAIT TO CONNECT", statusView.text.toString())

            callPrivateMethod(
                activity,
                "statusText",
                arrayOf(String::class.java, Int::class.javaPrimitiveType!!),
                "● $hidden",
                Color.CYAN
            )
            assertEquals("Hidden status '$hidden' leaked via statusText", "● PLEASE WAIT TO CONNECT", statusView.text.toString())
        }

        // Other internal stage/URL messages must stay masked as PLEASE WAIT TO CONNECT on main status TextView
        val internalStatuses = listOf(
            "ORIGINAL PORTAL URL DETECTED",
            "Original Portal Detected",
            "Portal Detected",
            "Router Detected",
            "VPN CONNECTED",
            "VPN Disconnected",
            "REFRESHING GOOGLE (1)...",
            "http://172.16.0.1/login"
        )
        for (internal in internalStatuses) {
            callPrivateMethod(activity, "workflowStatus", arrayOf(String::class.java), internal)
            assertEquals("● PLEASE WAIT TO CONNECT", statusView.text.toString())
        }

        // Router panel option removed from Home Page per user request
        val routerPanel = getPrivateField<LinearLayout>(activity, "routerPanel")
        assertNull("Router panel must not be attached to home screen view hierarchy", routerPanel.parent)

        // Requirement 6: Lower LIVE PORTAL & AUTOMATION BROWSER panel hidden, internal WebView stays alive & full size
        val rootView = getPrivateField<LinearLayout>(activity, "root")
        val browserHeading = findTextViewWithExactText(rootView, "🌐 LIVE PORTAL & AUTOMATION BROWSER")
        assertNotNull(browserHeading)
        val webViewPanel = browserHeading?.parent as? View
        assertNotNull(webViewPanel)
        assertEquals(View.GONE, webViewPanel?.visibility)

        val liveUsageHeading = findTextViewWithExactText(rootView, "📈 LIVE INTERNET USAGE GRAPH")
        assertNotNull(liveUsageHeading)
        assertEquals(View.VISIBLE, liveUsageHeading?.visibility)

        val internalWebView = getPrivateField<WebView>(activity, "webView")
        assertEquals(View.VISIBLE, internalWebView.visibility)
        assertEquals(0f, internalWebView.alpha, 0.001f)
        assertTrue(internalWebView.settings.javaScriptEnabled)

        // Requirement 3: Floating banner stays hidden before all verification + VPN complete
        val floatingBanner = getPrivateField<LinearLayout>(activity, "floatingConnectedBanner")
        assertEquals(View.GONE, floatingBanner.visibility)

        // Calling markInternetConnected prematurely MUST NOT show the success banner
        callPrivateMethod(activity, "markInternetConnected")
        assertEquals(View.GONE, floatingBanner.visibility)
        assertFalse(getPrivateBooleanField(activity, "netWorkingVerified"))

        // Satisfy VPN + all automation verification flags
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val vpnNetwork = ShadowNetwork.newInstance(202)
        @Suppress("DEPRECATION")
        val vpnInfo = ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED,
            ConnectivityManager.TYPE_VPN,
            0,
            true,
            NetworkInfo.State.CONNECTED
        )
        val vpnCaps = ShadowNetworkCapabilities.newInstance()
        shadowOf(vpnCaps).addTransportType(NetworkCapabilities.TRANSPORT_VPN)
        shadowOf(vpnCaps).removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
        shadowOf(cm).addNetwork(vpnNetwork, vpnInfo)
        shadowOf(cm).setNetworkCapabilities(vpnNetwork, vpnCaps)

        setPrivateField(activity, "portalUrl", "https://wifi.realportal.example/login")
        setPrivateField(activity, "stepNotificationUrlDetected", true)
        setPrivateField(activity, "stepOriginalPortalOpened", true)
        setPrivateField(activity, "stepLoginCompleted", true)
        setPrivateField(activity, "stepLogoutControlDetected", true)
        setPrivateField(activity, "stepVpnConnectedConfirmed", true)
        setPrivateField(activity, "stepReturnedFromVpnToWebView", true)
        setPrivateField(activity, "stepLogoutVerified", true)
        setPrivateField(activity, "stepSecondSignInCompleted", true)
        setPrivateField(activity, "googlePageLoadedInWebView", true)
        setPrivateField(activity, "realInternetProbeVerified", true)

        callPrivateMethod(activity, "markInternetConnected")
        shadowOf(Looper.getMainLooper()).idle()

        assertTrue(getPrivateBooleanField(activity, "netWorkingVerified"))
        assertEquals("● CONNECTED", statusView.text.toString())
        assertEquals(View.VISIBLE, floatingBanner.visibility)

        val bannerTexts = collectAllTextViews(floatingBanner).map { it.text.toString() }
        assertTrue(bannerTexts.contains("✓ CONNECTED SUCCESSFULLY"))
        assertTrue(bannerTexts.contains("INTERNET VERIFIED • VPN CONNECTED"))

        // Requirement 8: Duplicate internet-check probe must NOT start once netWorkingVerified is true
        setPrivateField(activity, "netCheckRunning", false)
        callPrivateMethod(activity, "startLiveNetWorkingCheck")
        assertFalse(getPrivateBooleanField(activity, "netCheckRunning"))

        controller.destroy()
    }

    @Test
    fun googleCheckValidationRejectsPortalHostAndAllowsGoogleHttps() {
        val controller = Robolectric.buildActivity(MainActivity::class.java)
        val activity = controller.create().get()
        setPrivateField(activity, "portalUrl", "https://hotspot.example.com/login")

        val isValidGoogle = activity.javaClass.getDeclaredMethod("isValidGoogleCheckUrl", String::class.java)
            .apply { isAccessible = true }

        assertTrue(isValidGoogle.invoke(activity, "https://www.google.com/?ul_chk=123") as Boolean)
        assertFalse(isValidGoogle.invoke(activity, "https://hotspot.example.com/login") as Boolean)
        assertFalse(isValidGoogle.invoke(activity, "about:blank") as Boolean)
        assertFalse(isValidGoogle.invoke(activity, "chrome-error://chromewebdata/") as Boolean)

        controller.destroy()
    }

    @Test
    fun statusDisplayFilterHidesOnlyLoginLogoutAndPreservesAllOtherStatuses() {
        val hidden = listOf(
            "Login",
            "Logout",
            "Login Detected",
            "Logout Detected",
            "Login Successful",
            "Logout Successful",
            "Detected Login",
            "Detected Logout",
            "Login Page Opening",
            "Logout Page Detecting",
            "● LOGIN IN PROGRESS",
            "● LOGOUT IN PROGRESS",
            "● LOGIN PAGE OPENING",
            "● LOGOUT PAGE DETECTED"
        )
        for (msg in hidden) {
            assertTrue("Expected status to be hidden: $msg", StatusDisplayFilter.isHiddenLoginLogoutStatus(msg))
        }

        val visible = listOf(
            "Original Portal Detected",
            "Portal Detected",
            "Connecting, Please Wait",
            "Please Wait",
            "Connected",
            "Connected Successful",
            "Connection Successful",
            "System Ready",
            "Ready",
            "Router Detected",
            "VPN Connected",
            "VPN Disconnected",
            "Key Verification Status",
            "ACTIVATION KEY VERIFIED",
            "PORTAL PAGE LOADING...",
            "CHECKING INTERNET CONNECTION..."
        )
        for (msg in visible) {
            assertFalse("Expected status to remain visible: $msg", StatusDisplayFilter.isHiddenLoginLogoutStatus(msg))
        }
    }

    @Test
    @Suppress("DEPRECATION")
    fun wifiRouterInfoExtractsDynamicSsidAndUpdatesWithNetworkChanges() {
        assertEquals("CafeWifi", PortalNetworkHelper.cleanSsid("\"CafeWifi\""))
        assertEquals("Office-5G", PortalNetworkHelper.cleanSsid("Office-5G"))
        assertNull(PortalNetworkHelper.cleanSsid("<unknown ssid>"))
        assertNull(PortalNetworkHelper.cleanSsid("0x"))
        assertNull(PortalNetworkHelper.cleanSsid(""))

        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val shadowCm = shadowOf(cm)
        shadowCm.clearAllNetworks()
        shadowCm.setActiveNetworkInfo(null)

        // Initially no Wi-Fi network
        val disconnected = PortalNetworkHelper.getWifiRouterInfo(context, cm)
        assertFalse(disconnected.connected)
        assertNull(disconnected.ssid)
        assertEquals("DISCONNECTED", disconnected.statusLabel)

        // Connect Wi-Fi #1 with captive portal capability
        val wifiNetwork = ShadowNetwork.newInstance(301)
        val wifiNetInfo = ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED,
            ConnectivityManager.TYPE_WIFI,
            0,
            true,
            NetworkInfo.State.CONNECTED
        )
        val portalCaps = ShadowNetworkCapabilities.newInstance()
        shadowOf(portalCaps).addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
        shadowOf(portalCaps).addCapability(NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL)
        shadowCm.addNetwork(wifiNetwork, wifiNetInfo)
        shadowCm.setNetworkCapabilities(wifiNetwork, portalCaps)

        val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
        val wifiInfo1 = WifiInfo.Builder().setSsid("Campus_WiFi_A".toByteArray()).build()
        shadowOf(wm).setConnectionInfo(wifiInfo1)

        val info1 = PortalNetworkHelper.getWifiRouterInfo(context, cm, wifiNetwork, portalCaps)
        assertTrue(info1.connected)
        assertEquals("Campus_WiFi_A", info1.ssid)
        assertEquals("CONNECTED • PORTAL DETECTED", info1.statusLabel)

        // Switch Wi-Fi #2 and transition to validated online
        val onlineCaps = ShadowNetworkCapabilities.newInstance()
        shadowOf(onlineCaps).addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
        shadowOf(onlineCaps).addCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        shadowCm.setNetworkCapabilities(wifiNetwork, onlineCaps)

        val wifiInfo2 = WifiInfo.Builder().setSsid("Hotel_Guest_5G".toByteArray()).build()
        shadowOf(wm).setConnectionInfo(wifiInfo2)

        val info2 = PortalNetworkHelper.getWifiRouterInfo(context, cm, wifiNetwork, onlineCaps)
        assertTrue(info2.connected)
        assertEquals("Hotel_Guest_5G", info2.ssid)
        assertEquals("CONNECTED • ONLINE", info2.statusLabel)
    }

    @Test
    fun homePageSideBySideButtonsEqualWidthAndStartButtonVisibleWithoutScrolling() {
        val dm = context.resources.displayMetrics
        val savedDensity = dm.density
        val savedWidth = dm.widthPixels
        val savedHeight = dm.heightPixels

        try {
            // Simulate a compact 360x640dp phone screen (e.g., 1080x1920 @ 3.0 density)
            dm.density = 3.0f
            dm.widthPixels = 1080
            dm.heightPixels = 1920

            val controller = Robolectric.buildActivity(MainActivity::class.java)
            val activity = controller.create().get()
            callPrivateMethod(activity, "createScreen")

            val saveBtn = getPrivateField<Button>(activity, "saveLoginButton")
            val startBtn = getPrivateField<Button>(activity, "startLoaderButton")
            val rootView = getPrivateField<LinearLayout>(activity, "root")

            // Hide permission warning banners as on a configured device
            getPrivateField<Button>(activity, "notifAccessButton").visibility = View.GONE
            getPrivateField<Button>(activity, "vpnAutoAccessButton").visibility = View.GONE

            assertEquals("SAVE LOGIN DETAILS", saveBtn.text.toString())
            assertEquals("▶ START ULTRA LOADER", startBtn.text.toString())

            // Measure and layout at 1080x1920 (minus ~150px status/nav inset => 1770px app viewport)
            val viewportHeightPx = 1770
            rootView.measure(
                View.MeasureSpec.makeMeasureSpec(1080, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(viewportHeightPx, View.MeasureSpec.EXACTLY)
            )
            rootView.layout(0, 0, 1080, viewportHeightPx)

            assertTrue("Save button must occupy usable width", saveBtn.measuredWidth > 350)

            // Locate startBtn bottom relative to the ScrollView viewport to verify no scrolling needed
            val startCoords = IntArray(2)
            val rootCoords = IntArray(2)
            startBtn.getLocationOnScreen(startCoords)
            rootView.getLocationOnScreen(rootCoords)
            val startBottomInViewport = (startCoords[1] - rootCoords[1]) + startBtn.measuredHeight
            assertTrue(
                "START button bottom ($startBottomInViewport px) must fit within viewport ($viewportHeightPx px) without scrolling",
                startBottomInViewport <= viewportHeightPx
            )

            controller.destroy()
        } finally {
            dm.density = savedDensity
            dm.widthPixels = savedWidth
            dm.heightPixels = savedHeight
        }
    }


    @Test
    fun incomingNotificationUrlLaunchesWhetherNotLoggedInOrAlreadyLoggedIn() {
        ActivationManager.cipherDelegate = object : ActivationManager.CipherDelegate {
            override fun encrypt(plain: ByteArray): ByteArray = plain
            override fun decrypt(payload: ByteArray): ByteArray = payload
        }
        try {
            ActivationManager.clearAllLicensesForTesting(context)
            ActivationManager.upsertLicense(
                context,
                ActivationManager.License(
                    key = "ULTR-TEST-1234",
                    deviceId = "test-device",
                    expiresAt = System.currentTimeMillis() + 86_400_000L,
                    status = ActivationManager.STATUS_ACTIVE,
                    durationDays = 7,
                    paidAmount = 200
                )
            )

            val controller = Robolectric.buildActivity(MainActivity::class.java)
            val activity = controller.create().get()
            callPrivateMethod(activity, "createScreen")

            setPrivateField(activity, "appInitialized", true)

            // Case 1: Not yet logged in (Stage.IDLE) -> tapping notification / VIEW intent launches portal flow
            val url1 = "https://portal.hotel-wifi.example/auth"
            val viewIntent1 = Intent(Intent.ACTION_VIEW, Uri.parse(url1))
            val handled1 = callPrivateMethod(
                activity,
                "handleIncomingLaunchIntent",
                arrayOf(Intent::class.java),
                viewIntent1
            ) as Boolean
            assertTrue(handled1)
            shadowOf(Looper.getMainLooper()).idle()
            assertEquals(url1, getPrivateField<String>(activity, "activeSessionUrl"))

            // Case 2: Already logged in (netWorkingVerified = true, Stage.FINISHED) -> tapping another portal notification still opens ULTRA LOADER for that URL
            val stageEnumClass = Class.forName("com.apumsw1.ultraloader.MainActivity\$Stage")
            val finishedStage = stageEnumClass.enumConstants!!.first { (it as Enum<*>).name == "FINISHED" }
            setPrivateField(activity, "stage", finishedStage)
            setPrivateField(activity, "netWorkingVerified", true)

            val url2 = "https://portal.cafe-wifi.example/status"
            val viewIntent2 = Intent(Intent.ACTION_VIEW, Uri.parse(url2))
            val handled2 = callPrivateMethod(
                activity,
                "handleIncomingLaunchIntent",
                arrayOf(Intent::class.java),
                viewIntent2
            ) as Boolean
            assertTrue(handled2)
            shadowOf(Looper.getMainLooper()).idle()
            assertEquals(url2, getPrivateField<String>(activity, "activeSessionUrl"))

            controller.destroy()
        } finally {
            ActivationManager.clearAllLicensesForTesting(context)
            ActivationManager.resetCipherForProduction()
        }
    }

    @Test
    fun multiUrlRankingDropsConnectivityAndIrrelevantLinksForBothNotificationTypes() {
        val candidates = listOf(
            "http://detectportal.firefox.com/canonical.html",
            "https://connectivitycheck.gstatic.com/generate_24",
            "https://portal.example.com/privacy-policy",
            "http://172.16.0.1/login?dst=http://example.com"
        )
        val pickedPortal = PortalNetworkHelper.selectBestPortalUrl(
            candidates,
            WifiNotificationListener.TYPE_PORTAL_LOGIN
        )
        assertEquals("http://172.16.0.1/login?dst=http://example.com", pickedPortal)

        val venueCandidates = listOf(
            "https://wifi.airport.example/terms",
            "https://wifi.airport.example/welcome/status",
            "http://captive.apple.com/hotspot-detect.html"
        )
        val pickedVenue = PortalNetworkHelper.selectBestPortalUrl(
            venueCandidates,
            WifiNotificationListener.TYPE_VIEW_WEBSITE
        )
        assertEquals("https://wifi.airport.example/welcome/status", pickedVenue)
    }

    @Test
    fun notificationListenerSupportsBothTypesAndPurgesStaleSessionOnWifiChange() {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val shadowCm = shadowOf(cm)
        val wifiNetwork = ShadowNetwork.newInstance(401)
        @Suppress("DEPRECATION")
        val wifiInfo = ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED,
            ConnectivityManager.TYPE_WIFI,
            0,
            true,
            NetworkInfo.State.CONNECTED
        )
        val wifiCaps = ShadowNetworkCapabilities.newInstance()
        shadowOf(wifiCaps).addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
        shadowCm.addNetwork(wifiNetwork, wifiInfo)
        shadowCm.setNetworkCapabilities(wifiNetwork, wifiCaps)

        val listener = Robolectric.buildService(WifiNotificationListener::class.java).create().get()

        val loginNotif = Notification.Builder(context)
            .setContentTitle("Sign in to Wi-Fi network")
            .setContentText("Open http://detectportal.firefox.com/success.txt or http://192.168.10.1/login")
            .build()
        val loginSbn = StatusBarNotification(
            "com.android.networkstack",
            "com.android.networkstack",
            10,
            "portal_tag",
            1000,
            0,
            0,
            loginNotif,
            UserHandle.getUserHandleForUid(1000),
            System.currentTimeMillis()
        )
        listener.onNotificationPosted(loginSbn)

        val capturedLogin = WifiNotificationListener.getSessionCapturedPortal(context)
        assertNotNull(capturedLogin)
        assertEquals("http://192.168.10.1/login", capturedLogin?.first)
        assertEquals(WifiNotificationListener.TYPE_PORTAL_LOGIN, capturedLogin?.second)

        // Tag captured session with Wi-Fi A fingerprint, then query with Wi-Fi B -> stale session purged
        WifiNotificationListener.markSessionCaptured(
            context,
            "http://192.168.10.1/login",
            WifiNotificationListener.TYPE_PORTAL_LOGIN,
            "Campus_A|192.168.10.1|401"
        )
        assertNotNull(
            WifiNotificationListener.getSessionCapturedPortal(context, "Campus_A|192.168.10.1|401")
        )
        assertNull(
            WifiNotificationListener.getSessionCapturedPortal(context, "Cafe_B|10.0.0.1|402")
        )
    }

    @Test
    fun vpnAutomationBridgeUsesDeadlineWithoutSixClickCap() {
        VpnAutomationBridge.disarm()
        VpnAutomationBridge.arm(60_000L)

        // Must support far more than 6 click attempts while within the deadline
        repeat(12) {
            assertTrue(VpnAutomationBridge.isArmed())
            assertTrue(VpnAutomationBridge.canAttemptClick(minIntervalMs = 0L))
            VpnAutomationBridge.recordClickAttempt()
        }
        assertEquals(12, VpnAutomationBridge.getClickAttempts())

        VpnAutomationBridge.disarm()
        assertFalse(VpnAutomationBridge.isArmed())
        assertFalse(VpnAutomationBridge.canAttemptClick(minIntervalMs = 0L))
    }

    @Test
    fun portalJsScriptsEnforceStrictAuthAndLogoutVerificationRules() {
        val autoLoginJs = PortalJsScripts.buildAutoLoginScript("dXNlcjE=", "cGFzczE=", true, true)
        assertTrue(autoLoginJs.contains("isNegativeAuthControl"))
        assertTrue(autoLoginJs.contains("isInteractiveControl"))
        assertTrue(autoLoginJs.contains("forgot"))

        val checkLoginJs = PortalJsScripts.buildCheckLoginScript()
        assertTrue(checkLoginJs.contains("LOGIN_FAILED_ERROR"))
        assertTrue(checkLoginJs.contains("logoutCand && !pfMatch"))
        assertTrue(checkLoginJs.contains("loggedInText && !pfMatch"))
        assertFalse(checkLoginJs.contains("bodyText.indexOf('welcome')"))

        val detectLogoutJs = PortalJsScripts.buildDetectLogoutScript()
        assertTrue(detectLogoutJs.contains("isInteractiveControl(el)"))

        val verifyLogoutJs = PortalJsScripts.buildVerifyLogoutScript("http://172.16.0.1/status")
        assertTrue(verifyLogoutJs.contains("LOGOUT_VERIFIED_LOGIN_FORM"))
        assertTrue(verifyLogoutJs.contains("LOGOUT_STILL_PRESENT"))
    }

    @Test
    fun vpnDisconnectAndInternetUnavailableAndWifiResetBehaveCorrectly() {
        val controller = Robolectric.buildActivity(MainActivity::class.java)
        val activity = controller.create().get()
        callPrivateMethod(activity, "createScreen")
        setPrivateField(activity, "appInitialized", true)

        // Verify exact 3s post-VPN delay constant and 60s logout deadline constant
        val companion = MainActivity::class.java.getDeclaredField("Companion").apply { isAccessible = true }.get(null)
        val vpnDelayField = MainActivity::class.java.getDeclaredField("VPN_RETURN_LOGOUT_DELAY_MS").apply { isAccessible = true }
        val logoutTimeoutField = MainActivity::class.java.getDeclaredField("LOGOUT_SEARCH_TIMEOUT_MS").apply { isAccessible = true }
        assertEquals(3000L, vpnDelayField.getLong(companion))
        assertEquals(60_000L, logoutTimeoutField.getLong(companion))

        // Connect OS VPN
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val vpnNetwork = ShadowNetwork.newInstance(502)
        @Suppress("DEPRECATION")
        val vpnInfo = ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED,
            ConnectivityManager.TYPE_VPN,
            0,
            true,
            NetworkInfo.State.CONNECTED
        )
        val vpnCaps = ShadowNetworkCapabilities.newInstance()
        shadowOf(vpnCaps).addTransportType(NetworkCapabilities.TRANSPORT_VPN)
        shadowOf(vpnCaps).removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
        shadowOf(cm).addNetwork(vpnNetwork, vpnInfo)
        shadowOf(cm).setNetworkCapabilities(vpnNetwork, vpnCaps)

        // Even with OS VPN connected & Google loaded, realInternetProbeVerified=false MUST block markInternetConnected()
        setPrivateField(activity, "stepNotificationUrlDetected", true)
        setPrivateField(activity, "stepOriginalPortalOpened", true)
        setPrivateField(activity, "stepLoginCompleted", true)
        setPrivateField(activity, "stepLogoutControlDetected", true)
        setPrivateField(activity, "stepVpnConnectedConfirmed", true)
        setPrivateField(activity, "stepReturnedFromVpnToWebView", true)
        setPrivateField(activity, "stepLogoutVerified", true)
        setPrivateField(activity, "stepSecondSignInCompleted", true)
        setPrivateField(activity, "googlePageLoadedInWebView", true)
        setPrivateField(activity, "realInternetProbeVerified", false)

        callPrivateMethod(activity, "markInternetConnected")
        assertFalse(getPrivateBooleanField(activity, "netWorkingVerified"))
        assertEquals("● PLEASE WAIT TO CONNECT", getPrivateField<TextView>(activity, "status").text.toString())

        // Verify resetForNewWifiSession clears previous session state and reverts to IDLE + PLEASE WAIT TO CONNECT
        setPrivateField(activity, "portalUrl", "http://172.16.0.1/status")
        setPrivateField(activity, "activeSessionUrl", "http://172.16.0.1/status")
        setPrivateField(activity, "netWorkingVerified", true)
        callPrivateMethod(
            activity,
            "resetForNewWifiSession",
            arrayOf(ConnectivityManager::class.java, android.net.Network::class.java, String::class.java),
            cm,
            null,
            "NewWifi|10.1.1.1|999"
        )
        assertEquals("", getPrivateField<String>(activity, "portalUrl"))
        assertNull(getPrivateField<String?>(activity, "activeSessionUrl"))
        assertFalse(getPrivateBooleanField(activity, "netWorkingVerified"))
        assertEquals("IDLE", (getPrivateField<Any>(activity, "stage") as Enum<*>).name)
        assertEquals("● PLEASE WAIT TO CONNECT", getPrivateField<TextView>(activity, "status").text.toString())

        controller.destroy()
    }

    @Test
    fun splitCredentialsLeftAndSaveButtonRightWithConnectedBannerAndDetailedRedDotGlobe() {
        val dm = context.resources.displayMetrics
        val savedDensity = dm.density
        val savedWidth = dm.widthPixels
        val savedHeight = dm.heightPixels
        try {
            dm.density = 3.0f
            dm.widthPixels = 1080
            dm.heightPixels = 1920

            val controller = Robolectric.buildActivity(MainActivity::class.java)
            val activity = controller.create().get()
            callPrivateMethod(activity, "createScreen")
            setPrivateField(activity, "appInitialized", true)

            val rootView = getPrivateField<LinearLayout>(activity, "root")
            val userEdit = getPrivateField<android.widget.EditText>(activity, "userInput")
            val saveBtn = getPrivateField<Button>(activity, "saveLoginButton")
            val defaultBtn = getPrivateField<Button>(activity, "defaultAppButton")
            val startBtn = getPrivateField<Button>(activity, "startLoaderButton")
            val terminalView = getPrivateField<View>(activity, "hackingTerminalView")
            val radarView = getPrivateField<View>(activity, "cyberRadarView")
            val globeView = getPrivateField<View>(activity, "globeView")
            val banner = getPrivateField<LinearLayout>(activity, "floatingConnectedBanner")

            getPrivateField<Button>(activity, "notifAccessButton").visibility = View.GONE
            getPrivateField<Button>(activity, "vpnAutoAccessButton").visibility = View.GONE

            val viewportHeightPx = 1770
            rootView.measure(
                View.MeasureSpec.makeMeasureSpec(1080, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(viewportHeightPx, View.MeasureSpec.EXACTLY)
            )
            rootView.layout(0, 0, 1080, viewportHeightPx)

            val userBounds = getBoundsInAncestor(userEdit, rootView)
            val saveBounds = getBoundsInAncestor(saveBtn, rootView)
            val defaultBounds = getBoundsInAncestor(defaultBtn, rootView)
            val startBounds = getBoundsInAncestor(startBtn, rootView)

            val rightActionsCol = saveBtn.parent as LinearLayout
            val credentialsRow = rightActionsCol.parent as LinearLayout
            assertEquals(LinearLayout.VERTICAL, rightActionsCol.orientation)
            assertEquals(LinearLayout.HORIZONTAL, credentialsRow.orientation)
            assertEquals("⚙ DEFAULT BROWSER", defaultBtn.text.toString())
            assertTrue("Save button left (${saveBounds[0]}) must sit to the right of User ID right (${userBounds[2]})", saveBounds[0] > userBounds[2])
            assertTrue("Default Browser button (${defaultBounds[1]}) must sit below Save button (${saveBounds[3]})", defaultBounds[1] >= saveBounds[3])
            assertTrue("Start button top (${startBounds[1]}) must sit below Default Browser bottom (${defaultBounds[3]})", startBounds[1] >= defaultBounds[3])
            assertTrue("START button bottom (${startBounds[3]} px) must fit within viewport ($viewportHeightPx px)", startBounds[3] <= viewportHeightPx)
            assertTrue("Hacking terminal view must be visible inside Data Usage (>= 150px on 3x)", terminalView.measuredHeight >= 150)
            assertTrue("Radar view must be enlarged (>= 195px on 3x)", radarView.measuredHeight >= 195)

            // Verify GlobeView has countryBorders and no drawLocationBadge rotating text
            val bordersField = globeView.javaClass.getDeclaredField("countryBorders").apply { isAccessible = true }
            val borders = bordersField.get(globeView) as List<*>
            assertTrue("GlobeView must define detailed countryBorders", borders.size >= 30)
            val hasBadgeMethod = globeView.javaClass.declaredMethods.any { it.name == "drawLocationBadge" }
            assertFalse("GlobeView must not draw rotating text location badge", hasBadgeMethod)

            // Verify buildClickLogoutScript handles ALREADY_LOGGED_OUT
            assertTrue(PortalJsScripts.buildClickLogoutScript(null).contains("ALREADY_LOGGED_OUT"))

            // Verify markInternetConnected enables both top status AND bottom animated banner
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val vpnNetwork = ShadowNetwork.newInstance(601)
            @Suppress("DEPRECATION")
            val vpnInfo = ShadowNetworkInfo.newInstance(
                NetworkInfo.DetailedState.CONNECTED,
                ConnectivityManager.TYPE_VPN,
                0,
                true,
                NetworkInfo.State.CONNECTED
            )
            val vpnCaps = ShadowNetworkCapabilities.newInstance()
            shadowOf(vpnCaps).addTransportType(NetworkCapabilities.TRANSPORT_VPN)
            shadowOf(vpnCaps).removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
            shadowOf(cm).addNetwork(vpnNetwork, vpnInfo)
            shadowOf(cm).setNetworkCapabilities(vpnNetwork, vpnCaps)

            setPrivateField(activity, "stepNotificationUrlDetected", true)
            setPrivateField(activity, "stepOriginalPortalOpened", true)
            setPrivateField(activity, "stepLoginCompleted", true)
            setPrivateField(activity, "stepLogoutControlDetected", true)
            setPrivateField(activity, "stepVpnConnectedConfirmed", true)
            setPrivateField(activity, "stepReturnedFromVpnToWebView", true)
            setPrivateField(activity, "stepLogoutVerified", true)
            setPrivateField(activity, "stepSecondSignInCompleted", true)
            setPrivateField(activity, "googlePageLoadedInWebView", true)
            setPrivateField(activity, "realInternetProbeVerified", true)

            callPrivateMethod(activity, "markInternetConnected")
            assertTrue(getPrivateBooleanField(activity, "netWorkingVerified"))
            assertEquals("● CONNECTED", getPrivateField<TextView>(activity, "status").text.toString())
            assertEquals(View.VISIBLE, banner.visibility)

            controller.destroy()
        } finally {
            dm.density = savedDensity
            dm.widthPixels = savedWidth
            dm.heightPixels = savedHeight
        }
    }

    @Test
    fun hackingTerminalViewReplacesFakeCommandsWithRealMonitoringAndSanitization() {
        ActivationManager.cipherDelegate = object : ActivationManager.CipherDelegate {
            override fun encrypt(plain: ByteArray): ByteArray = plain
            override fun decrypt(payload: ByteArray): ByteArray = payload
        }
        try {
            TerminalMonitorBus.resetForTesting()
            ActivationManager.clearAllLicensesForTesting(context)
            ActivationManager.upsertLicense(
                context,
                ActivationManager.License(
                    key = "ULTR-REAL-9876",
                    deviceId = "test-dev",
                    expiresAt = System.currentTimeMillis() + 5 * 86_400_000L,
                    status = ActivationManager.STATUS_ACTIVE,
                    durationDays = 5,
                    paidAmount = 150
                )
            )

            // 1. Strict auth & PORTAL-word sanitization
            assertNull(TerminalSanitizer.sanitize("LOGIN FORM SEARCHING", allowPortalWord = false))
            assertNull(TerminalSanitizer.sanitize("PORTAL LOGIN VERIFIED", allowPortalWord = true))
            assertNull(TerminalSanitizer.sanitize("CLICKING PORTAL LOGOUT", allowPortalWord = true))
            assertNull(TerminalSanitizer.sanitize("PORTAL RUNNING", allowPortalWord = false))
            assertEquals("PORTAL LOADING...", TerminalSanitizer.sanitize("PORTAL LOADING...", allowPortalWord = true))
            assertEquals("WAIT PROCESSING...", TerminalSanitizer.sanitize("WAIT PROCESSING...", allowPortalWord = false))
            assertEquals(
                "VPN CONNECTED — NOW NEXT STEP RUNNING",
                TerminalSanitizer.sanitize("VPN CONNECTED — NOW NEXT STEP RUNNING", allowPortalWord = false)
            )

            // 2. Clean domain-only extraction (no query strings, search terms, or private paths)
            assertEquals("youtube.com", TerminalSanitizer.extractCleanDomain("https://m.youtube.com/watch?v=dQw4w9WgXcQ"))
            assertEquals("google.com", TerminalSanitizer.extractCleanDomain("https://www.google.com/search?q=private+query"))
            assertNull(TerminalSanitizer.extractCleanDomain("how to login wifi"))
            assertNull(TerminalSanitizer.extractCleanDomain("about:blank"))
            assertNull(TerminalSanitizer.extractCleanDomain("chrome-error://chromewebdata/"))
            assertNull(TerminalSanitizer.extractCleanDomain("https://user:secret@example.com/"))

            // 3. RealTerminalFeed emits zero fake commands and cycles real telemetry + live VPN timer
            val feed = RealTerminalFeed(Color.CYAN, Color.GREEN, Color.RED)
            val seedAndTicker = mutableListOf<String>()
            seedAndTicker.addAll(feed.getSeedLines().map { it.first })
            repeat(10) {
                seedAndTicker.add(feed.nextLine(nowWallMs = 1_700_000_000_000L, nowElapsedMs = 10_000L).first)
            }
            val forbiddenFakeFragments = listOf("init --matrix", "AES-256", "iptables", "0x1000", "sha256sum", "pkt_frame", "dns_doh")
            for (line in seedAndTicker) {
                for (fake in forbiddenFakeFragments) {
                    assertFalse("Terminal line must not contain fake command '$fake': $line", line.contains(fake, ignoreCase = true))
                }
                assertFalse("Terminal line must not contain forbidden auth words: $line", TerminalSanitizer.containsForbiddenAuthWords(line))
            }

            // 4. Activity integration: workflow, VPN connect/disconnect, IP pre/post, browser domain, license telemetry
            val controller = Robolectric.buildActivity(MainActivity::class.java)
            val activity = controller.create().get()
            callPrivateMethod(activity, "createScreen")
            setPrivateField(activity, "appInitialized", true)

            callPrivateMethod(activity, "syncTerminalLicenseMetrics", arrayOf(Boolean::class.javaPrimitiveType!!), true)
            callPrivateMethod(activity, "refreshSystemMetrics", arrayOf(Intent::class.java), null as Intent?)

            // Set Pre-VPN IP, then simulate VPN connect -> VPN IP -> VPN disconnect
            val termFeed = getPrivateField<RealTerminalFeed>(activity, "terminalFeed")
            termFeed.preVpnPublicIp = "203.0.113.10"
            callPrivateMethod(
                activity,
                "syncTerminalVpnState",
                arrayOf(Boolean::class.javaPrimitiveType!!, Boolean::class.javaPrimitiveType!!),
                false,
                false
            )
            callPrivateMethod(
                activity,
                "syncTerminalVpnState",
                arrayOf(Boolean::class.javaPrimitiveType!!, Boolean::class.javaPrimitiveType!!),
                true,
                false
            )
            termFeed.vpnPublicIp = "198.51.100.42"

            // Emit workflow & browser domain events
            callPrivateMethod(
                activity,
                "pushTerminalEvent",
                arrayOf(String::class.java, Int::class.javaPrimitiveType!!, Boolean::class.javaPrimitiveType!!),
                "PORTAL LOADING...",
                Color.CYAN,
                true
            )
            callPrivateMethod(
                activity,
                "pushTerminalEvent",
                arrayOf(String::class.java, Int::class.javaPrimitiveType!!, Boolean::class.javaPrimitiveType!!),
                "INTERNET NEXT PROCESS RUNNING",
                Color.CYAN,
                false
            )
            callPrivateMethod(
                activity,
                "pushTerminalEvent",
                arrayOf(String::class.java, Int::class.javaPrimitiveType!!, Boolean::class.javaPrimitiveType!!),
                "NEXT STEP: GOOGLE REFRESH",
                Color.CYAN,
                false
            )
            TerminalMonitorBus.postVisitedDomain("https://www.youtube.com/watch?v=123", "BROWSER")
            shadowOf(Looper.getMainLooper()).idle()

            val collected = mutableListOf<String>()
            repeat(20) {
                collected.add(termFeed.nextLine().first)
            }

            assertTrue("Expected PORTAL LOADING... in feed: $collected", collected.contains("PORTAL LOADING..."))
            assertTrue("Expected VPN CONNECTED — NOW NEXT STEP RUNNING in feed: $collected", collected.contains("VPN CONNECTED — NOW NEXT STEP RUNNING"))
            assertTrue("Expected INTERNET NEXT PROCESS RUNNING in feed: $collected", collected.contains("INTERNET NEXT PROCESS RUNNING"))
            assertTrue("Expected NEXT STEP: GOOGLE REFRESH in feed: $collected", collected.contains("NEXT STEP: GOOGLE REFRESH"))
            assertTrue("Expected Pre-VPN & Post-VPN IP line in feed: $collected", collected.any { it.contains("203.0.113.10") && it.contains("198.51.100.42") })
            assertTrue("Expected real license masked key in feed: $collected", collected.any { it.contains("ULTR-R••••9876") })
            assertTrue("Expected VPN live timer UP: in feed: $collected", collected.any { it.startsWith("VPN:ON @") && it.contains("UP:") })

            // Verify zero forbidden auth words anywhere in history
            for (line in termFeed.snapshotHistory()) {
                assertFalse("Forbidden auth keyword leaked in terminal history: $line", TerminalSanitizer.containsForbiddenAuthWords(line))
            }

            controller.destroy()
        } finally {
            TerminalMonitorBus.resetForTesting()
            ActivationManager.clearAllLicensesForTesting(context)
            ActivationManager.resetCipherForProduction()
        }
    }

    @Test
    fun vpnFallbackBridgeEnforcesSingle120sDeadlineAndMutualExclusion() {
        val companion = MainActivity::class.java.getDeclaredField("Companion").apply { isAccessible = true }.get(null)
        val fallbackTimeoutField = MainActivity::class.java.getDeclaredField("VPN_LOGOUT_FALLBACK_TIMEOUT_MS").apply { isAccessible = true }
        assertEquals(120_000L, fallbackTimeoutField.getLong(companion))
        assertEquals(120_000L, VpnAutomationBridge.DEFAULT_FALLBACK_TIMEOUT_MS)

        VpnAutomationBridge.resetFallbackState()
        val t0 = SystemClock.elapsedRealtime()
        val deadline1 = VpnAutomationBridge.startFallbackWindowIfNeeded(sessionId = 11L, nowElapsedMs = t0)
        assertEquals(t0 + 120_000L, deadline1)

        // Calling again with same sessionId must NOT reset or extend the deadline
        ShadowSystemClock.advanceBy(Duration.ofSeconds(30))
        val deadline2 = VpnAutomationBridge.startFallbackWindowIfNeeded(sessionId = 11L, nowElapsedMs = SystemClock.elapsedRealtime())
        assertEquals(deadline1, deadline2)
        assertFalse(VpnAutomationBridge.hasFallbackDeadlineExpired())

        VpnAutomationBridge.arm(60_000L)
        assertTrue(VpnAutomationBridge.isArmed())

        // Mutual exclusion: normal VPN claim prevents fallback claim
        assertTrue(VpnAutomationBridge.tryClaimNormalVpnLogout())
        assertFalse(VpnAutomationBridge.tryClaimFallbackTrigger())
        VpnAutomationBridge.releaseNormalVpnLogoutClaim()

        // Advance past 120s: deadline expires, arm becomes inactive, fallback claim succeeds once
        ShadowSystemClock.advanceBy(Duration.ofSeconds(95))
        assertTrue(VpnAutomationBridge.hasFallbackDeadlineExpired())
        assertFalse(VpnAutomationBridge.isArmed())
        assertTrue(VpnAutomationBridge.tryClaimFallbackTrigger())
        assertFalse(VpnAutomationBridge.tryClaimFallbackTrigger())
        assertFalse(VpnAutomationBridge.tryClaimNormalVpnLogout())
        assertFalse(VpnAutomationBridge.claimReturnToApp())

        // Genuinely new session resets and gets a new 120s deadline
        val deadline3 = VpnAutomationBridge.startFallbackWindowIfNeeded(sessionId = 12L)
        assertTrue(deadline3 > deadline1)
        assertFalse(VpnAutomationBridge.isLogoutFallbackTriggered())
        assertFalse(VpnAutomationBridge.isNormalVpnLogoutStarted())
    }

    private fun buildInitializedTestActivity(
        launchIntent: Intent? = null,
        savedInstanceState: android.os.Bundle? = null
    ): Pair<org.robolectric.android.controller.ActivityController<MainActivity>, MainActivity> {
        val controller = if (launchIntent != null) {
            Robolectric.buildActivity(MainActivity::class.java, launchIntent)
        } else {
            Robolectric.buildActivity(MainActivity::class.java)
        }
        controller.create(savedInstanceState)
        val activity = controller.get()
        callPrivateMethod(activity, "createScreen")
        setPrivateField(activity, "appInitialized", true)
        callPrivateMethod(activity, "restorePersistedLogoutControl")
        callPrivateMethod(activity, "restorePersistedVpnFallbackStateIfNeeded")
        controller.start().resume()
        if (launchIntent != null) {
            callPrivateMethod(activity, "handleIncomingLaunchIntent", arrayOf(Intent::class.java), launchIntent)
        }
        shadowOf(Looper.getMainLooper()).idle()
        return controller to activity
    }

    @Test
    fun scenarioA_normalVpnSuccessBefore120sPreserves3SecondDelayAndBlocksFallback() {
        ActivationManager.cipherDelegate = object : ActivationManager.CipherDelegate {
            override fun encrypt(plain: ByteArray): ByteArray = plain
            override fun decrypt(payload: ByteArray): ByteArray = payload
        }
        try {
            installActiveTestLicense()
            val (controller, activity) = buildInitializedTestActivity()

            setPrivateField(activity, "workflowSessionId", 101L)
            setPrivateField(activity, "portalUrl", "http://172.16.0.1/status")
            setPrivateField(activity, "stepNotificationUrlDetected", true)
            setPrivateField(activity, "stepOriginalPortalOpened", true)
            setPrivateField(activity, "stepLoginCompleted", true)
            setPrivateField(activity, "stepLogoutControlDetected", true)
            setPrivateField(
                activity,
                "detectedLogoutControl",
                DetectedLogoutControl(pageUrl = "http://172.16.0.1/status", id = "logoutBtn", text = "Logout")
            )

            callPrivateMethod(activity, "openThunderVpn")
            assertEquals("WAIT_VPN", (getPrivateField<Any>(activity, "stage") as Enum<*>).name)
            val deadline = getPrivateField<Long>(activity, "vpnFallbackDeadlineElapsedMs")
            assertTrue(deadline > 0L)
            assertFalse(getPrivateBooleanField(activity, "logoutFallbackTriggered"))

            // Connect OS VPN at +20s (well before 120s deadline)
            ShadowSystemClock.advanceBy(Duration.ofSeconds(20))
            attachMockVpnNetwork(701)
            callPrivateMethod(activity, "onVpnStateChanged", arrayOf(Boolean::class.javaPrimitiveType!!), true)

            assertEquals("LOGOUT", (getPrivateField<Any>(activity, "stage") as Enum<*>).name)
            assertTrue(getPrivateBooleanField(activity, "normalVpnLogoutStarted"))
            assertTrue(getPrivateBooleanField(activity, "vpnReturnDelayPending"))
            assertFalse(getPrivateBooleanField(activity, "logoutFallbackTriggered"))
            assertFalse(VpnAutomationBridge.isArmed())

            // Even after advancing past 120s, normal VPN claim prevents duplicate fallback
            ShadowSystemClock.advanceBy(Duration.ofSeconds(110))
            callPrivateMethod(activity, "checkAndTriggerVpnFallbackTimeout")
            assertFalse(getPrivateBooleanField(activity, "logoutFallbackTriggered"))

            controller.destroy()
        } finally {
            ActivationManager.clearAllLicensesForTesting(context)
            ActivationManager.resetCipherForProduction()
        }
    }

    @Test
    fun scenarioBAndC_vpnFailureOrDelayTriggersFallbackAt120sWithoutResettingDeadline() {
        ActivationManager.cipherDelegate = object : ActivationManager.CipherDelegate {
            override fun encrypt(plain: ByteArray): ByteArray = plain
            override fun decrypt(payload: ByteArray): ByteArray = payload
        }
        try {
            installActiveTestLicense()
            val (controller, activity) = buildInitializedTestActivity()

            setPrivateField(activity, "workflowSessionId", 202L)
            setPrivateField(activity, "portalUrl", "http://172.16.0.1/status")
            setPrivateField(activity, "stepNotificationUrlDetected", true)
            setPrivateField(activity, "stepOriginalPortalOpened", true)
            setPrivateField(activity, "stepLoginCompleted", true)
            setPrivateField(activity, "stepLogoutControlDetected", true)
            setPrivateField(
                activity,
                "detectedLogoutControl",
                DetectedLogoutControl(pageUrl = "http://172.16.0.1/status", id = "logoutBtn", text = "Logout")
            )

            // Thunder VPN is not installed in Robolectric PM -> triggers launch failure branch
            callPrivateMethod(activity, "openThunderVpn")
            assertEquals("WAIT_VPN", (getPrivateField<Any>(activity, "stage") as Enum<*>).name)
            val initialDeadline = getPrivateField<Long>(activity, "vpnFallbackDeadlineElapsedMs")
            assertTrue(initialDeadline > 0L)

            // Repeated VPN checks, re-opens, and disconnect callbacks at +30s and +60s must NOT reset deadline
            ShadowSystemClock.advanceBy(Duration.ofSeconds(30))
            callPrivateMethod(activity, "checkVpnStatus")
            callPrivateMethod(activity, "openThunderVpn")
            assertEquals(initialDeadline, getPrivateField<Long>(activity, "vpnFallbackDeadlineElapsedMs"))

            ShadowSystemClock.advanceBy(Duration.ofSeconds(30))
            callPrivateMethod(activity, "onVpnStateChanged", arrayOf(Boolean::class.javaPrimitiveType!!), false)
            assertEquals(initialDeadline, getPrivateField<Long>(activity, "vpnFallbackDeadlineElapsedMs"))
            assertFalse(getPrivateBooleanField(activity, "logoutFallbackTriggered"))

            // Advance remaining 60s to reach exact 120s deadline
            ShadowSystemClock.advanceBy(Duration.ofSeconds(60))
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(100))

            assertTrue(getPrivateBooleanField(activity, "logoutFallbackTriggered"))
            assertTrue(VpnAutomationBridge.isLogoutFallbackTriggered())
            assertFalse(VpnAutomationBridge.isArmed())
            assertEquals("LOGOUT", (getPrivateField<Any>(activity, "stage") as Enum<*>).name)

            // Scenario G: late VPN connect or duplicate timeout callback must not start normal VPN logout
            attachMockVpnNetwork(702)
            callPrivateMethod(activity, "onVpnStateChanged", arrayOf(Boolean::class.javaPrimitiveType!!), true)
            callPrivateMethod(activity, "checkAndTriggerVpnFallbackTimeout")
            assertFalse(getPrivateBooleanField(activity, "normalVpnLogoutStarted"))

            controller.destroy()
        } finally {
            ActivationManager.clearAllLicensesForTesting(context)
            ActivationManager.resetCipherForProduction()
        }
    }

    @Test
    fun scenarioD_deadlineSurvivesPauseAndRecreationAndTriggersFallbackOnTimeoutReturn() {
        ActivationManager.cipherDelegate = object : ActivationManager.CipherDelegate {
            override fun encrypt(plain: ByteArray): ByteArray = plain
            override fun decrypt(payload: ByteArray): ByteArray = payload
        }
        try {
            installActiveTestLicense()
            val (controller1, activity1) = buildInitializedTestActivity()

            setPrivateField(activity1, "workflowSessionId", 303L)
            setPrivateField(activity1, "portalUrl", "http://172.16.0.1/status")
            setPrivateField(activity1, "stepNotificationUrlDetected", true)
            setPrivateField(activity1, "stepOriginalPortalOpened", true)
            setPrivateField(activity1, "stepLoginCompleted", true)
            setPrivateField(activity1, "stepLogoutControlDetected", true)
            val logoutCtrl = DetectedLogoutControl(pageUrl = "http://172.16.0.1/status", id = "logoutBtn", text = "Logout")
            setPrivateField(activity1, "detectedLogoutControl", logoutCtrl)
            callPrivateMethod(activity1, "persistDetectedLogoutControl", arrayOf(DetectedLogoutControl::class.java), logoutCtrl)

            callPrivateMethod(activity1, "openThunderVpn")
            val savedDeadline = getPrivateField<Long>(activity1, "vpnFallbackDeadlineElapsedMs")
            assertTrue(savedDeadline > 0L)

            val savedState = android.os.Bundle()
            controller1.pause().saveInstanceState(savedState).stop().destroy()

            // Advance 120s while Activity was paused/destroyed, then recreate and deliver ACTION_RETURN_FROM_VPN_TIMEOUT
            ShadowSystemClock.advanceBy(Duration.ofSeconds(121))
            val returnIntent = Intent(context, MainActivity::class.java).apply {
                action = VpnAutomationBridge.ACTION_RETURN_FROM_VPN_TIMEOUT
            }
            val (controller2, activity2) = buildInitializedTestActivity(
                launchIntent = returnIntent,
                savedInstanceState = savedState
            )

            assertEquals(savedDeadline, getPrivateField<Long>(activity2, "vpnFallbackDeadlineElapsedMs"))
            assertTrue(getPrivateBooleanField(activity2, "logoutFallbackTriggered"))
            assertEquals("LOGOUT", (getPrivateField<Any>(activity2, "stage") as Enum<*>).name)

            controller2.destroy()
        } finally {
            ActivationManager.clearAllLicensesForTesting(context)
            ActivationManager.resetCipherForProduction()
        }
    }

    @Test
    fun scenarioE_vpnConnectedJustBefore120sPreventsDuplicateFallback() {
        ActivationManager.cipherDelegate = object : ActivationManager.CipherDelegate {
            override fun encrypt(plain: ByteArray): ByteArray = plain
            override fun decrypt(payload: ByteArray): ByteArray = payload
        }
        try {
            installActiveTestLicense()
            val (controller, activity) = buildInitializedTestActivity()

            setPrivateField(activity, "workflowSessionId", 404L)
            setPrivateField(activity, "portalUrl", "http://172.16.0.1/status")
            setPrivateField(activity, "stepNotificationUrlDetected", true)
            setPrivateField(activity, "stepOriginalPortalOpened", true)
            setPrivateField(activity, "stepLoginCompleted", true)
            setPrivateField(activity, "stepLogoutControlDetected", true)
            setPrivateField(
                activity,
                "detectedLogoutControl",
                DetectedLogoutControl(pageUrl = "http://172.16.0.1/status", id = "logoutBtn", text = "Logout")
            )

            callPrivateMethod(activity, "openThunderVpn")
            ShadowSystemClock.advanceBy(Duration.ofSeconds(119))
            attachMockVpnNetwork(703)
            callPrivateMethod(activity, "onVpnStateChanged", arrayOf(Boolean::class.javaPrimitiveType!!), true)

            assertTrue(getPrivateBooleanField(activity, "normalVpnLogoutStarted"))
            assertFalse(getPrivateBooleanField(activity, "logoutFallbackTriggered"))
            assertEquals("LOGOUT", (getPrivateField<Any>(activity, "stage") as Enum<*>).name)

            // Cross 120s boundary immediately afterward; fallback must NOT trigger
            ShadowSystemClock.advanceBy(Duration.ofSeconds(2))
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(100))
            assertFalse(getPrivateBooleanField(activity, "logoutFallbackTriggered"))
            assertTrue(getPrivateBooleanField(activity, "normalVpnLogoutStarted"))

            controller.destroy()
        } finally {
            ActivationManager.clearAllLicensesForTesting(context)
            ActivationManager.resetCipherForProduction()
        }
    }

    @Test
    fun scenarioFAndG_fallbackLogoutAndCompletionWorkWithoutVpnOverWifi() {
        ActivationManager.cipherDelegate = object : ActivationManager.CipherDelegate {
            override fun encrypt(plain: ByteArray): ByteArray = plain
            override fun decrypt(payload: ByteArray): ByteArray = payload
        }
        try {
            installActiveTestLicense()
            val (controller, activity) = buildInitializedTestActivity()

            setPrivateField(activity, "workflowSessionId", 505L)
            setPrivateField(activity, "portalUrl", "http://172.16.0.1/status")
            setPrivateField(activity, "stepNotificationUrlDetected", true)
            setPrivateField(activity, "stepOriginalPortalOpened", true)
            setPrivateField(activity, "stepLoginCompleted", true)
            setPrivateField(activity, "stepLogoutControlDetected", true)
            setPrivateField(
                activity,
                "detectedLogoutControl",
                DetectedLogoutControl(pageUrl = "http://172.16.0.1/logout_page", id = "logoutBtn", text = "Logout")
            )

            // Trigger fallback with NO VPN connected
            callPrivateMethod(activity, "openThunderVpn")
            ShadowSystemClock.advanceBy(Duration.ofSeconds(121))
            callPrivateMethod(activity, "checkAndTriggerVpnFallbackTimeout")

            assertTrue(getPrivateBooleanField(activity, "logoutFallbackTriggered"))
            assertEquals("LOGOUT", (getPrivateField<Any>(activity, "stage") as Enum<*>).name)

            // Network error retry during fallback Logout must stay in LOGOUT (not revert to WAIT_VPN)
            callPrivateMethod(activity, "scheduleLogoutRetryAfterNetworkError")
            assertEquals("LOGOUT", (getPrivateField<Any>(activity, "stage") as Enum<*>).name)
            assertTrue(getPrivateBooleanField(activity, "awaitingLogoutPageReload"))

            // Disconnected VPN callback must NOT revert fallback LOGOUT back to WAIT_VPN
            callPrivateMethod(activity, "onVpnStateChanged", arrayOf(Boolean::class.javaPrimitiveType!!), false)
            assertEquals("LOGOUT", (getPrivateField<Any>(activity, "stage") as Enum<*>).name)

            // After logout is verified, second login & completion succeed without VPN
            setPrivateField(activity, "stepLogoutVerified", true)
            val waitSecondStage = Class.forName("${MainActivity::class.java.name}\$Stage")
                .enumConstants!!.first { (it as Enum<*>).name == "WAIT_SECOND_LOGIN" }
            setPrivateField(activity, "stage", waitSecondStage)
            setPrivateField(activity, "loginActionSearchAttempts", 12)
            callPrivateMethod(activity, "clickPortalLoginAgent")

            assertTrue(getPrivateBooleanField(activity, "stepSecondSignInCompleted"))
            assertEquals("CHECK_INTERNET", (getPrivateField<Any>(activity, "stage") as Enum<*>).name)

            setPrivateField(activity, "googlePageLoadedInWebView", true)
            setPrivateField(activity, "realInternetProbeVerified", true)
            callPrivateMethod(activity, "markInternetConnected")

            assertTrue(getPrivateBooleanField(activity, "netWorkingVerified"))
            assertEquals("FINISHED", (getPrivateField<Any>(activity, "stage") as Enum<*>).name)
            assertEquals("● CONNECTED", getPrivateField<TextView>(activity, "status").text.toString())

            controller.destroy()
        } finally {
            ActivationManager.clearAllLicensesForTesting(context)
            ActivationManager.resetCipherForProduction()
        }
    }

    private fun installActiveTestLicense() {
        ActivationManager.clearAllLicensesForTesting(context)
        ActivationManager.upsertLicense(
            context,
            ActivationManager.License(
                key = "ULTR-FALL-2026",
                deviceId = "test-dev",
                expiresAt = System.currentTimeMillis() + 5 * 86_400_000L,
                status = ActivationManager.STATUS_ACTIVE,
                durationDays = 5,
                paidAmount = 150
            )
        )
    }

    private fun attachMockVpnNetwork(netId: Int) {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val vpnNetwork = ShadowNetwork.newInstance(netId)
        @Suppress("DEPRECATION")
        val vpnInfo = ShadowNetworkInfo.newInstance(
            NetworkInfo.DetailedState.CONNECTED,
            ConnectivityManager.TYPE_VPN,
            0,
            true,
            NetworkInfo.State.CONNECTED
        )
        val vpnCaps = ShadowNetworkCapabilities.newInstance()
        shadowOf(vpnCaps).addTransportType(NetworkCapabilities.TRANSPORT_VPN)
        shadowOf(vpnCaps).removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
        shadowOf(cm).addNetwork(vpnNetwork, vpnInfo)
        shadowOf(cm).setNetworkCapabilities(vpnNetwork, vpnCaps)
    }

    private fun findTextViewWithExactText(view: View, text: String): TextView? {
        if (view is TextView && view.text?.toString() == text) return view
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                val found = findTextViewWithExactText(view.getChildAt(i), text)
                if (found != null) return found
            }
        }
        return null
    }

    private fun collectAllTextViews(view: View): List<TextView> {
        val out = mutableListOf<TextView>()
        if (view is TextView) out.add(view)
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                out.addAll(collectAllTextViews(view.getChildAt(i)))
            }
        }
        return out
    }

    private fun callPrivateMethod(
        target: Any,
        name: String,
        paramTypes: Array<Class<*>> = emptyArray(),
        vararg args: Any?
    ): Any? {
        val m: Method = target.javaClass.getDeclaredMethod(name, *paramTypes)
        m.isAccessible = true
        return m.invoke(target, *args)
    }

    @Suppress("UNCHECKED_CAST")
    private fun <T> getPrivateField(target: Any, name: String): T {
        val f: Field = target.javaClass.getDeclaredField(name)
        f.isAccessible = true
        return f.get(target) as T
    }

    private fun getPrivateBooleanField(target: Any, name: String): Boolean {
        val f: Field = target.javaClass.getDeclaredField(name)
        f.isAccessible = true
        return f.getBoolean(target)
    }

    private fun getBoundsInAncestor(view: View, ancestor: View): IntArray {
        var left = view.left
        var top = view.top
        var curr = view.parent
        while (curr is View && curr !== ancestor) {
            left += curr.left - curr.scrollX
            top += curr.top - curr.scrollY
            curr = curr.parent
        }
        return intArrayOf(left, top, left + view.measuredWidth, top + view.measuredHeight)
    }

    private fun setPrivateField(target: Any, name: String, value: Any?) {
        val f: Field = target.javaClass.getDeclaredField(name)
        f.isAccessible = true
        f.set(target, value)
    }
}
