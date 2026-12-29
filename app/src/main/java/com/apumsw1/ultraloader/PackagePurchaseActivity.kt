package com.apumsw1.ultraloader

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import org.json.JSONObject
import java.io.BufferedReader
import java.io.ByteArrayOutputStream
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.Executors

class PackagePurchaseActivity : AppCompatActivity() {

    companion object {
        private const val REQ_UPI_PAY = 4201
        private const val PACKAGE_POLL_MS = 5000L
        private const val ORDER_STATUS_POLL_MS = 3000L
        private const val MAX_UPLOAD_BYTES = 1_200_000
    }

    private val bgColor = 0xFF07111F.toInt()
    private val panelColor = 0xFF102038.toInt()
    private val cardColor = 0xFF142946.toInt()
    private val cyan = 0xFF00E1FF.toInt()
    private val green = 0xFF00EB91.toInt()
    private val amber = 0xFFFFB84D.toInt()
    private val red = 0xFFFF5E7E.toInt()
    private val white = 0xFFFFFFFF.toInt()
    private val muted = 0xFF9BB3CE.toInt()

    private val executor = Executors.newSingleThreadExecutor()
    private val handler = Handler(Looper.getMainLooper())

    private var connectivityManager: ConnectivityManager? = null
    private var networkCallbackRegistered = false
    private var isOnline = false
    private var isForeground = false

    private var packages: List<StorePackage> = emptyList()
    private var currentVersion: Int = 0
    private var activeUpiConfigured: Boolean = false
    private var activeUpiId: String = ""
    private var activePayeeName: String = ""
    private var activeUpiVerificationStatus: String = "UNCONFIGURED"
    private var selectedPackageId: String? = null
    private var selectedMethod: String = PaymentPurchaseSupport.METHOD_PHONEPE

    private var activeOrderId: String? = null
    private var currentOrder: PaymentOrderSnapshot? = null
    private var pendingSignalReportedForReturn = false
    private var qrExpanded = false
    private var renderedQrPayload: String? = null
    private var uploadInProgress = false

    private lateinit var upiSubtitleText: TextView
    private lateinit var connectivityBanner: TextView
    private lateinit var syncBadge: TextView
    private lateinit var packageSelectionSection: LinearLayout
    private lateinit var packagesContainer: LinearLayout
    private val methodButtons = linkedMapOf<String, TextView>()
    private lateinit var upiPayeeNoticeText: TextView
    private lateinit var payButton: TextView
    private lateinit var webCheckoutButton: TextView
    private lateinit var refreshPackagesButton: TextView

    private lateinit var orderStatusSection: LinearLayout
    private lateinit var orderSummaryText: TextView
    private lateinit var paymentStatusBadge: TextView
    private lateinit var clientSignalNotice: TextView
    private lateinit var qrCodeCard: LinearLayout
    private lateinit var qrImageView: ImageView
    private lateinit var qrCaptionText: TextView
    private lateinit var toggleQrButton: TextView
    private lateinit var copyUpiIdButton: TextView
    private lateinit var copyRemarkButton: TextView
    private lateinit var uploadScreenshotButton: TextView
    private lateinit var issuedKeyBox: LinearLayout
    private lateinit var issuedKeyValueText: TextView
    private lateinit var copyAndReturnButton: TextView
    private lateinit var retryOrderButton: TextView
    private lateinit var newPurchaseButton: TextView

    private val pickScreenshotLauncher = registerForActivityResult(
        ActivityResultContracts.PickVisualMedia()
    ) { uri: Uri? ->
        if (uri != null) {
            uploadPaymentScreenshot(uri)
        }
    }

    private val packagePollRunnable = object : Runnable {
        override fun run() {
            if (!isForeground || isFinishing || isDestroyed) return
            if (activeOrderId == null && isOnlineNow()) {
                fetchLivePackages(silent = true)
            }
            if (activeOrderId == null) {
                handler.postDelayed(this, PACKAGE_POLL_MS)
            }
        }
    }

    private val orderPollRunnable = object : Runnable {
        override fun run() {
            val oid = activeOrderId ?: return
            if (!isForeground || isFinishing || isDestroyed) return
            if (isOnlineNow()) {
                fetchOrderStatus(oid)
            }
            if (currentOrder?.paymentStatus != "Successful") {
                handler.postDelayed(this, ORDER_STATUS_POLL_MS)
            }
        }
    }

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            handler.post {
                updateConnectivityState()
                if (activeOrderId == null) {
                    fetchLivePackages(silent = false)
                } else {
                    activeOrderId?.let { fetchOrderStatus(it) }
                }
            }
        }

        override fun onLost(network: Network) {
            handler.post {
                updateConnectivityState()
            }
        }

        override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
            handler.post {
                updateConnectivityState()
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        @Suppress("DEPRECATION")
        window.statusBarColor = bgColor
        @Suppress("DEPRECATION")
        window.navigationBarColor = bgColor
        connectivityManager = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager

        buildUi()
        registerConnectivityWatcher()

        val savedOrderId = UpiPaymentHelper.loadActiveOrderId(this)
        if (!savedOrderId.isNullOrBlank()) {
            activeOrderId = savedOrderId
            showOrderStatusMode()
        } else {
            showPackageSelectionMode()
        }
        updateConnectivityState()
    }

    override fun onResume() {
        super.onResume()
        isForeground = true
        updateConnectivityState()

        val orderId = activeOrderId
        if (!orderId.isNullOrBlank()) {
            showOrderStatusMode()
            flushAnyDetectedSignalIfArmed(orderId)
            fetchOrderStatus(orderId)
            startOrderPolling()
        } else {
            showPackageSelectionMode()
            if (isOnlineNow()) {
                fetchLivePackages(silent = false)
            }
            startPackagePolling()
        }
    }

    override fun onPause() {
        isForeground = false
        handler.removeCallbacks(packagePollRunnable)
        handler.removeCallbacks(orderPollRunnable)
        super.onPause()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        if (networkCallbackRegistered) {
            try {
                connectivityManager?.unregisterNetworkCallback(networkCallback)
            } catch (_: Exception) {
            }
            networkCallbackRegistered = false
        }
        executor.shutdownNow()
        super.onDestroy()
    }

    @Suppress("DEPRECATION")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQ_UPI_PAY) return

        val orderId = activeOrderId ?: return
        val responseStr = data?.getStringExtra("response")
        val statusExtra = data?.getStringExtra("Status") ?: data?.getStringExtra("status")
        val txnRefExtra = data?.getStringExtra("txnRef") ?: data?.getStringExtra("txnId")
        val approvalRefExtra = data?.getStringExtra("ApprovalRefNo")

        val parsed = UpiPaymentHelper.parseUpiActivityResult(
            resultCode = resultCode,
            responseString = responseStr,
            statusExtra = statusExtra,
            txnRefExtra = txnRefExtra,
            approvalRefExtra = approvalRefExtra
        )

        val passiveSignal = PaymentSignalBridge.consumePendingSignal()
        val chosenSignal: String
        val chosenSource: String
        val chosenDetail: String
        val chosenTxnRef: String

        if (passiveSignal != null && passiveSignal.orderId == orderId) {
            chosenSignal = passiveSignal.signal
            chosenSource = passiveSignal.source
            chosenDetail = passiveSignal.detail
            chosenTxnRef = passiveSignal.upiTxnRef.ifBlank { parsed.third }
        } else {
            chosenSignal = parsed.first
            chosenSource = "UPI_INTENT"
            chosenDetail = parsed.second
            chosenTxnRef = parsed.third
        }

        pendingSignalReportedForReturn = true
        submitClientSignal(
            orderId = orderId,
            signal = chosenSignal,
            source = chosenSource,
            detail = chosenDetail,
            upiTxnRef = chosenTxnRef
        )
    }

    private fun flushAnyDetectedSignalIfArmed(orderId: String) {
        if (pendingSignalReportedForReturn) {
            pendingSignalReportedForReturn = false
            return
        }
        val signal = PaymentSignalBridge.consumePendingSignal() ?: return
        if (signal.orderId == orderId) {
            submitClientSignal(
                orderId = orderId,
                signal = signal.signal,
                source = signal.source,
                detail = signal.detail,
                upiTxnRef = signal.upiTxnRef
            )
        }
    }

    private fun buildUi() {
        val basePad = dp(16)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(bgColor)
            setPadding(basePad, basePad, basePad, dp(24))
        }

        val scroll = ScrollView(this).apply {
            setBackgroundColor(bgColor)
            isFillViewport = true
            addView(root)
        }

        ViewCompat.setOnApplyWindowInsetsListener(scroll) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            root.setPadding(
                basePad + bars.left,
                basePad + bars.top,
                basePad + bars.right,
                dp(24) + bars.bottom
            )
            insets
        }

        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val backBtn = makeActionButton("← BACK", roundedBg(panelColor, 10, cyan, 1), cyan).apply {
            minHeight = dp(48)
            minimumWidth = dp(48)
            setPadding(dp(12), dp(10), dp(12), dp(10))
            setOnClickListener { finish() }
        }

        val titleCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), 0, 0, 0)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        titleCol.addView(makeText("BUY ACTIVATION KEY", 17f, white, bold = true))
        upiSubtitleText = makeText("Syncing active UPI configuration...", 12f, cyan, bold = true)
        titleCol.addView(upiSubtitleText)

        topBar.addView(backBtn)
        topBar.addView(titleCol)
        root.addView(topBar)

        addSpace(root, 12)

        connectivityBanner = makeText("Checking internet connection...", 12f, cyan, bold = true).apply {
            setPadding(dp(12), dp(10), dp(12), dp(10))
            background = roundedBg(panelColor, 10, 0xFF28466B.toInt(), 1)
        }
        root.addView(connectivityBanner)

        addSpace(root, 8)

        syncBadge = makeText("Live server package sync ready", 11f, muted).apply {
            setPadding(dp(4), dp(2), dp(4), dp(2))
        }
        root.addView(syncBadge)

        addSpace(root, 12)

        // SECTION 1: LIVE PACKAGE SELECTION + PAYMENT OPTIONS
        packageSelectionSection = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }

        val pkgHeaderRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        pkgHeaderRow.addView(
            makeText("1. SELECT PACKAGE (LIVE SERVER PRICING)", 13f, white, bold = true).apply {
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            }
        )
        refreshPackagesButton = makeActionButton("REFRESH", roundedBg(panelColor, 8, cyan, 1), cyan).apply {
            textSize = 11f
            minHeight = dp(48)
            setPadding(dp(12), dp(8), dp(12), dp(8))
            setOnClickListener {
                if (!isOnlineNow()) {
                    toast("Internet connection is required to refresh live packages")
                } else {
                    fetchLivePackages(silent = false)
                }
            }
        }
        pkgHeaderRow.addView(refreshPackagesButton)
        packageSelectionSection.addView(pkgHeaderRow)

        addSpace(packageSelectionSection, 10)

        packagesContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        packageSelectionSection.addView(packagesContainer)

        addSpace(packageSelectionSection, 16)

        packageSelectionSection.addView(
            makeText("2. CHOOSE PAYMENT OPTION", 13f, white, bold = true)
        )
        addSpace(packageSelectionSection, 8)

        val paymentOptions = listOf(
            PaymentPurchaseSupport.METHOD_PHONEPE to "PhonePe",
            PaymentPurchaseSupport.METHOD_GPAY to "Google Pay",
            PaymentPurchaseSupport.METHOD_PAYTM to "Paytm",
            PaymentPurchaseSupport.METHOD_BHIM to "BHIM UPI",
            PaymentPurchaseSupport.METHOD_UPI_OTHER to "Other UPI Apps",
            PaymentPurchaseSupport.METHOD_QR_OTHER_PHONE to "Scan UPI QR"
        )

        methodButtons.clear()
        paymentOptions.chunked(2).forEachIndexed { rowIndex, rowItems ->
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply {
                    if (rowIndex > 0) topMargin = dp(8)
                }
            }
            rowItems.forEachIndexed { colIndex, (methodCode, label) ->
                val btn = makeActionButton(
                    label,
                    roundedBg(panelColor, 12, 0xFF334E73.toInt(), 1),
                    muted
                ).apply {
                    minHeight = dp(50)
                    layoutParams = LinearLayout.LayoutParams(0, dp(50), 1f).apply {
                        if (colIndex == 0) {
                            setMargins(0, 0, dp(5), 0)
                        } else {
                            setMargins(dp(5), 0, 0, 0)
                        }
                    }
                    setOnClickListener {
                        selectedMethod = methodCode
                        updateMethodStyles()
                        updatePayButtonState()
                    }
                }
                methodButtons[methodCode] = btn
                row.addView(btn)
            }
            packageSelectionSection.addView(row)
        }

        addSpace(packageSelectionSection, 10)

        upiPayeeNoticeText = makeText(
            "Checking server UPI configuration. Payments include a Unique Remark and require verified settlement or Main Admin confirmation before issuing your Activation Key.",
            11.5f,
            muted
        )
        packageSelectionSection.addView(upiPayeeNoticeText)

        addSpace(packageSelectionSection, 14)

        payButton = makeActionButton("PAY NOW", gradientBg(0xFF068B5F.toInt(), 0xFF15C98E.toInt(), 12), white).apply {
            minHeight = dp(54)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(54))
            setOnClickListener { onPayClicked() }
        }
        packageSelectionSection.addView(payButton)

        addSpace(packageSelectionSection, 10)

        webCheckoutButton = makeActionButton(
            "OPEN WEB CHECKOUT PORTAL",
            roundedBg(panelColor, 12, 0xFF3B5A82.toInt(), 1),
            cyan
        ).apply {
            minHeight = dp(48)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48))
            setOnClickListener {
                ActivationManager.openWebPurchaseFallback(this@PackagePurchaseActivity)
            }
        }
        packageSelectionSection.addView(webCheckoutButton)

        addSpace(packageSelectionSection, 10)

        val joinWaSelectBtn = makeActionButton(
            "JOIN WHATSAPP GROUP",
            roundedBg(0xFF128C7E.toInt(), 12, 0xFF25D366.toInt(), 1),
            white
        ).apply {
            contentDescription = "Join WhatsApp Group"
            setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.ic_whatsapp, 0, 0, 0)
            compoundDrawablePadding = dp(8)
            minHeight = dp(48)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48))
            setOnClickListener {
                ActivationManager.openWhatsAppGroup(this@PackagePurchaseActivity)
            }
        }
        packageSelectionSection.addView(joinWaSelectBtn)

        root.addView(packageSelectionSection)

        // SECTION 2: ORDER STATUS, QR CODE, SCREENSHOT UPLOAD & ADMIN VERIFICATION VIEW
        orderStatusSection = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            background = roundedBg(panelColor, 14, 0xFF28466B.toInt(), 1)
            setPadding(dp(16), dp(16), dp(16), dp(16))
        }

        orderStatusSection.addView(makeText("PAYMENT & VERIFICATION STATUS", 14f, cyan, bold = true))
        addSpace(orderStatusSection, 10)

        paymentStatusBadge = makeText("STATUS: PENDING", 15f, amber, bold = true).apply {
            gravity = Gravity.CENTER
            setPadding(dp(12), dp(10), dp(12), dp(10))
            background = roundedBg(0xFF292010.toInt(), 10, amber, 1)
        }
        orderStatusSection.addView(paymentStatusBadge)

        addSpace(orderStatusSection, 10)

        orderSummaryText = makeText("Loading order details...", 13f, white)
        orderStatusSection.addView(orderSummaryText)

        addSpace(orderStatusSection, 10)

        // Quick copy row for UPI ID & Unique Remark
        val copyToolsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        copyUpiIdButton = makeActionButton("COPY UPI ID", roundedBg(cardColor, 10, 0xFF3A5B84.toInt(), 1), cyan).apply {
            textSize = 12f
            minHeight = dp(48)
            layoutParams = LinearLayout.LayoutParams(0, dp(48), 1f).apply {
                setMargins(0, 0, dp(5), 0)
            }
            setOnClickListener {
                val upi = currentOrder?.recipientUpi.orEmpty()
                if (upi.isNotBlank()) {
                    copyToClipboard("UPI ID", upi)
                    toast("UPI ID copied: $upi")
                }
            }
        }
        copyRemarkButton = makeActionButton("COPY REMARK", roundedBg(cardColor, 10, 0xFF3A5B84.toInt(), 1), cyan).apply {
            textSize = 12f
            minHeight = dp(48)
            layoutParams = LinearLayout.LayoutParams(0, dp(48), 1f).apply {
                setMargins(dp(5), 0, 0, 0)
            }
            setOnClickListener {
                val remark = currentOrder?.uniqueRemark.orEmpty()
                if (remark.isNotBlank()) {
                    copyToClipboard("Payment Remark", remark)
                    toast("Payment remark copied: $remark")
                }
            }
        }
        copyToolsRow.addView(copyUpiIdButton)
        copyToolsRow.addView(copyRemarkButton)
        orderStatusSection.addView(copyToolsRow)

        addSpace(orderStatusSection, 10)

        // Scannable QR card
        qrCodeCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            visibility = View.GONE
            setPadding(dp(14), dp(14), dp(14), dp(14))
            background = roundedBg(white, 14, cyan, 2)
        }
        qrImageView = ImageView(this).apply {
            contentDescription = "UPI Payment QR Code"
            scaleType = ImageView.ScaleType.FIT_CENTER
            layoutParams = LinearLayout.LayoutParams(dp(220), dp(220))
        }
        qrCaptionText = makeText(
            "Scan with PhonePe, Google Pay, Paytm, BHIM, or any UPI app",
            12f,
            0xFF102038.toInt(),
            bold = true
        ).apply {
            gravity = Gravity.CENTER
        }
        qrCodeCard.addView(qrImageView)
        addSpace(qrCodeCard, 8)
        qrCodeCard.addView(qrCaptionText)
        orderStatusSection.addView(qrCodeCard)

        addSpace(orderStatusSection, 10)

        toggleQrButton = makeActionButton("SHOW UPI QR CODE", roundedBg(cardColor, 10, cyan, 1), cyan).apply {
            minHeight = dp(48)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48))
            setOnClickListener {
                qrExpanded = !qrExpanded
                updateQrVisibility()
            }
        }
        orderStatusSection.addView(toggleQrButton)

        addSpace(orderStatusSection, 10)

        uploadScreenshotButton = makeActionButton(
            "UPLOAD PAYMENT SCREENSHOT",
            gradientBg(0xFF0B6BD3.toInt(), 0xFF1EA7F5.toInt(), 10),
            white
        ).apply {
            minHeight = dp(48)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48))
            setOnClickListener {
                if (!isOnlineNow()) {
                    toast("Internet connection is required to upload screenshot")
                    return@setOnClickListener
                }
                if (uploadInProgress) return@setOnClickListener
                pickScreenshotLauncher.launch(
                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                )
            }
        }
        orderStatusSection.addView(uploadScreenshotButton)

        addSpace(orderStatusSection, 10)

        clientSignalNotice = makeText("", 12f, muted).apply {
            setPadding(dp(10), dp(10), dp(10), dp(10))
            background = roundedBg(bgColor, 10, 0xFF2C4566.toInt(), 1)
        }
        orderStatusSection.addView(clientSignalNotice)

        addSpace(orderStatusSection, 12)

        issuedKeyBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(dp(14), dp(14), dp(14), dp(14))
            background = roundedBg(0xFF0A2A22.toInt(), 12, green, 2)
        }
        issuedKeyBox.addView(makeText("PAYMENT CONFIRMED • KEY ISSUED", 13f, green, bold = true))
        addSpace(issuedKeyBox, 6)
        issuedKeyBox.addView(makeText("Please First Copy Your Key", 13f, cyan, bold = true))
        addSpace(issuedKeyBox, 6)
        issuedKeyValueText = makeText("", 15f, white, bold = true).apply {
            setTextIsSelectable(true)
        }
        issuedKeyBox.addView(issuedKeyValueText)
        addSpace(issuedKeyBox, 12)
        copyAndReturnButton = makeActionButton("COPY KEY & GO TO ACTIVATION", gradientBg(0xFF087BEA.toInt(), 0xFF20B9F0.toInt(), 10), white).apply {
            minHeight = dp(48)
            setOnClickListener {
                val k = currentOrder?.activationKey.orEmpty()
                if (k.isNotBlank()) {
                    ActivationManager.copyToClipboard(this@PackagePurchaseActivity, k)
                    ActivationManager.setPendingPurchasedKey(this@PackagePurchaseActivity, k)
                    UpiPaymentHelper.clearActiveOrder(this@PackagePurchaseActivity)
                    PaymentSignalBridge.clearAll()
                    setResult(
                        Activity.RESULT_OK,
                        Intent().putExtra(PaymentPurchaseSupport.EXTRA_PURCHASED_KEY, k)
                    )
                    finish()
                }
            }
        }
        issuedKeyBox.addView(copyAndReturnButton)
        orderStatusSection.addView(issuedKeyBox)

        addSpace(orderStatusSection, 12)

        val orderButtonsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        retryOrderButton = makeActionButton("OPEN UPI APP", roundedBg(cardColor, 10, cyan, 1), cyan).apply {
            minHeight = dp(48)
            layoutParams = LinearLayout.LayoutParams(0, dp(48), 1f).apply {
                setMargins(0, 0, dp(6), 0)
            }
            setOnClickListener {
                val order = currentOrder
                val uri = order?.upiUri.orEmpty()
                val method = order?.paymentMethod ?: selectedMethod
                if (order != null && uri.isNotBlank() && isOnlineNow()) {
                    val launchMethod = if (UpiPaymentHelper.isDirectAppMethod(method)) {
                        method
                    } else {
                        PaymentPurchaseSupport.METHOD_UPI_OTHER
                    }
                    launchUpiPaymentIntent(order.orderId, order.amount, launchMethod, uri)
                } else {
                    toast("Create a new order or reconnect to internet first")
                }
            }
        }
        newPurchaseButton = makeActionButton("START NEW ORDER", roundedBg(0xFF1D2C42.toInt(), 10, 0xFF476489.toInt(), 1), white).apply {
            minHeight = dp(48)
            layoutParams = LinearLayout.LayoutParams(0, dp(48), 1f).apply {
                setMargins(dp(6), 0, 0, 0)
            }
            setOnClickListener {
                PaymentSignalBridge.clearAll()
                UpiPaymentHelper.clearActiveOrder(this@PackagePurchaseActivity)
                activeOrderId = null
                currentOrder = null
                qrExpanded = false
                renderedQrPayload = null
                showPackageSelectionMode()
                if (isOnlineNow()) {
                    fetchLivePackages(silent = false)
                }
                startPackagePolling()
            }
        }
        orderButtonsRow.addView(retryOrderButton)
        orderButtonsRow.addView(newPurchaseButton)
        orderStatusSection.addView(orderButtonsRow)

        addSpace(orderStatusSection, 10)

        val joinWaOrderBtn = makeActionButton(
            "JOIN WHATSAPP GROUP",
            roundedBg(0xFF128C7E.toInt(), 10, 0xFF25D366.toInt(), 1),
            white
        ).apply {
            contentDescription = "Join WhatsApp Group"
            setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.ic_whatsapp, 0, 0, 0)
            compoundDrawablePadding = dp(8)
            minHeight = dp(48)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48))
            setOnClickListener {
                ActivationManager.openWhatsAppGroup(this@PackagePurchaseActivity)
            }
        }
        orderStatusSection.addView(joinWaOrderBtn)

        root.addView(orderStatusSection)

        setContentView(scroll)
        updateMethodStyles()
        updatePayButtonState()
    }

    private fun showPackageSelectionMode() {
        packageSelectionSection.visibility = View.VISIBLE
        orderStatusSection.visibility = View.GONE
        handler.removeCallbacks(orderPollRunnable)
    }

    private fun showOrderStatusMode() {
        packageSelectionSection.visibility = View.GONE
        orderStatusSection.visibility = View.VISIBLE
        handler.removeCallbacks(packagePollRunnable)
    }

    private fun startPackagePolling() {
        handler.removeCallbacks(packagePollRunnable)
        handler.postDelayed(packagePollRunnable, PACKAGE_POLL_MS)
    }

    private fun startOrderPolling() {
        handler.removeCallbacks(orderPollRunnable)
        handler.postDelayed(orderPollRunnable, ORDER_STATUS_POLL_MS)
    }

    private fun registerConnectivityWatcher() {
        val cm = connectivityManager ?: return
        try {
            cm.registerDefaultNetworkCallback(networkCallback)
            networkCallbackRegistered = true
        } catch (_: Exception) {
            networkCallbackRegistered = false
        }
    }

    private fun isOnlineNow(): Boolean {
        val cm = connectivityManager ?: return false
        return try {
            val active = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(active) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } catch (_: Exception) {
            false
        }
    }

    private fun updateConnectivityState() {
        isOnline = isOnlineNow()
        if (isOnline) {
            connectivityBanner.text = "● ONLINE — Live server package pricing active"
            connectivityBanner.setTextColor(green)
            connectivityBanner.background = roundedBg(0xFF0A2422.toInt(), 10, green, 1)
        } else {
            connectivityBanner.text = "● OFFLINE — Reconnect to load live packages and pay"
            connectivityBanner.setTextColor(red)
            connectivityBanner.background = roundedBg(0xFF2B111C.toInt(), 10, red, 1)
        }
        updatePayButtonState()
    }

    private fun updateMethodStyles() {
        for ((methodCode, button) in methodButtons) {
            val isSelected = methodCode == selectedMethod
            button.background = roundedBg(
                if (isSelected) cardColor else panelColor,
                12,
                if (isSelected) cyan else 0xFF334E73.toInt(),
                if (isSelected) 2 else 1
            )
            button.setTextColor(if (isSelected) cyan else muted)
        }
    }

    private fun updatePayButtonState() {
        val chosenPkg = packages.firstOrNull { it.id == selectedPackageId }
        val enabled = isOnline && activeUpiConfigured && activeUpiId.isNotBlank() && chosenPkg != null
        payButton.isEnabled = enabled
        payButton.alpha = if (enabled) 1f else 0.45f
        payButton.text = when {
            !isOnline -> "OFFLINE — CHECKOUT DISABLED"
            !activeUpiConfigured || activeUpiId.isBlank() -> "UPI NOT CONFIGURED BY ADMIN"
            chosenPkg == null -> "SELECT A PACKAGE TO CONTINUE"
            selectedMethod == PaymentPurchaseSupport.METHOD_QR_OTHER_PHONE ->
                "SHOW UPI QR (${chosenPkg.currencySymbol()}${chosenPkg.price})"
            selectedMethod == PaymentPurchaseSupport.METHOD_UPI_OTHER ->
                "CHOOSE UPI APP (${chosenPkg.currencySymbol()}${chosenPkg.price})"
            else ->
                "PAY ${chosenPkg.currencySymbol()}${chosenPkg.price} VIA ${UpiPaymentHelper.methodDisplayName(selectedMethod).uppercase()}"
        }
    }

    private fun renderPackages() {
        packagesContainer.removeAllViews()
        if (packages.isEmpty()) {
            packagesContainer.addView(
                makeText(
                    if (isOnline) "No active packages configured on server." else "Offline — packages unavailable.",
                    13f,
                    muted
                )
            )
            updatePayButtonState()
            return
        }

        if (selectedPackageId == null || packages.none { it.id == selectedPackageId }) {
            selectedPackageId = packages.firstOrNull()?.id
        }

        for (pkg in packages) {
            val isSelected = pkg.id == selectedPackageId
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(14), dp(12), dp(14), dp(12))
                background = roundedBg(
                    if (isSelected) cardColor else panelColor,
                    12,
                    if (isSelected) cyan else 0xFF284261.toInt(),
                    if (isSelected) 2 else 1
                )
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply {
                    setMargins(0, 0, 0, dp(10))
                }
                isClickable = true
                isFocusable = true
                setOnClickListener {
                    selectedPackageId = pkg.id
                    renderPackages()
                }
            }

            val topRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
            }
            topRow.addView(
                makeText(pkg.name, 15f, if (isSelected) cyan else white, bold = true).apply {
                    layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                }
            )
            topRow.addView(
                makeText("${pkg.currencySymbol()}${pkg.price}", 16f, green, bold = true)
            )
            card.addView(topRow)

            val metaLine = buildString {
                append("${pkg.durationDays} day(s) validity • ${pkg.currency}")
                if (pkg.description.isNotBlank()) {
                    append(" • ${pkg.description}")
                }
            }
            card.addView(makeText(metaLine, 12f, muted))

            packagesContainer.addView(card)
        }

        updatePayButtonState()
    }

    private fun fetchLivePackages(silent: Boolean) {
        if (!silent) {
            syncBadge.text = "Syncing live packages from server..."
        }
        executor.execute {
            val result = httpGet("${PaymentPurchaseSupport.BASE_API_URL}/api/packages")
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                val parsed = result?.let { UpiPaymentHelper.parsePackageCatalogJson(it) }
                if (parsed == null) {
                    if (!silent) {
                        syncBadge.text = "Could not sync packages (check internet and retry)"
                    }
                    return@runOnUiThread
                }
                currentVersion = parsed.version
                activeUpiConfigured = parsed.upiConfigured
                activeUpiId = parsed.upiId
                activePayeeName = parsed.payeeName
                activeUpiVerificationStatus = parsed.upiVerificationStatus
                packages = parsed.packages
                if (activeUpiConfigured && activeUpiId.isNotBlank()) {
                    val nameHint = if (activePayeeName.isNotBlank()) " ($activePayeeName)" else " (UPI Name Verification Unavailable)"
                    upiSubtitleText.text = "UPI Payee: $activeUpiId$nameHint"
                    upiSubtitleText.setTextColor(cyan)
                    upiPayeeNoticeText.text =
                        "Payments go directly to $activeUpiId$nameHint. Include the generated Unique Remark in your UPI note; settled payments or Main Admin confirmation issue your Activation Key."
                } else {
                    upiSubtitleText.text = "UPI Receiver Not Configured"
                    upiSubtitleText.setTextColor(amber)
                    upiPayeeNoticeText.text =
                        "Receiver UPI ID is not configured on the server right now. Contact support or check back later."
                }
                syncBadge.text = "Synced live v${parsed.version} • ${parsed.packages.size} active package(s)"
                renderPackages()
            }
        }
    }

    private fun onPayClicked() {
        if (!isOnlineNow()) {
            toast("Reconnect to internet before initiating payment")
            return
        }
        val pkg = packages.firstOrNull { it.id == selectedPackageId } ?: run {
            toast("Select a package first")
            return
        }

        if (selectedMethod == PaymentPurchaseSupport.METHOD_UPI_OTHER) {
            if (!UpiPaymentHelper.hasAnyUpiAppInstalled(this)) {
                toast("No UPI app detected. Use Scan UPI QR or Open Web Checkout Portal.")
                return
            }
        } else if (UpiPaymentHelper.isDirectAppMethod(selectedMethod)) {
            val targetAppPkg = UpiPaymentHelper.targetPackageForMethod(selectedMethod)
            if (targetAppPkg.isNotBlank() && !UpiPaymentHelper.isPackageInstalled(this, targetAppPkg)) {
                val appName = UpiPaymentHelper.methodDisplayName(selectedMethod)
                toast("$appName is not installed. Try Other UPI Apps or Scan UPI QR.")
                return
            }
        }

        payButton.isEnabled = false
        payButton.text = "CREATING SECURE ORDER..."

        val deviceId = ActivationManager.getStableDeviceId(this)
        val reqBody = JSONObject()
            .put("packageId", pkg.id)
            .put("deviceId", deviceId)
            .put("paymentMethod", selectedMethod)
            .put("requestId", UUID.randomUUID().toString())
            .toString()

        executor.execute {
            val raw = httpPost("${PaymentPurchaseSupport.BASE_API_URL}/api/payments/create", reqBody)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                updatePayButtonState()
                val order = raw?.let { UpiPaymentHelper.parseOrderStatusJson(it) }
                if (order == null || (order.upiUri.isBlank() && order.qrPayload.isBlank())) {
                    val errMsg = try {
                        JSONObject(raw.orEmpty()).optString("error", "")
                    } catch (_: Exception) {
                        ""
                    }
                    toast(errMsg.ifBlank { "Unable to create order. Refresh packages and retry." })
                    fetchLivePackages(silent = false)
                    return@runOnUiThread
                }

                activeOrderId = order.orderId
                currentOrder = order
                qrExpanded = order.paymentMethod == PaymentPurchaseSupport.METHOD_QR_OTHER_PHONE
                UpiPaymentHelper.saveActiveOrder(this, order.orderId, order.paymentMethod)
                showOrderStatusMode()
                renderOrderStatus(order)

                if (UpiPaymentHelper.isDirectAppMethod(order.paymentMethod) && order.upiUri.isNotBlank()) {
                    launchUpiPaymentIntent(order.orderId, order.amount, order.paymentMethod, order.upiUri)
                }
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun launchUpiPaymentIntent(
        orderId: String,
        amount: Int,
        paymentMethod: String,
        upiUri: String
    ) {
        PaymentSignalBridge.arm(orderId = orderId, expectedAmount = amount, method = paymentMethod)
        try {
            val intent = UpiPaymentHelper.buildSafeUpiIntent(upiUri, paymentMethod)
            if (paymentMethod.equals(PaymentPurchaseSupport.METHOD_UPI_OTHER, ignoreCase = true)) {
                val chooser = Intent.createChooser(intent, "Choose UPI App")
                startActivityForResult(chooser, REQ_UPI_PAY)
            } else {
                startActivityForResult(intent, REQ_UPI_PAY)
            }
        } catch (_: Exception) {
            PaymentSignalBridge.disarm()
            toast("Unable to open selected UPI app. Use Scan UPI QR below.")
            qrExpanded = true
            updateQrVisibility()
        }
    }

    private fun submitClientSignal(
        orderId: String,
        signal: String,
        source: String,
        detail: String,
        upiTxnRef: String
    ) {
        val deviceId = ActivationManager.getStableDeviceId(this)
        val body = JSONObject()
            .put("orderId", orderId)
            .put("deviceId", deviceId)
            .put("signal", signal)
            .put("source", source)
            .put("detail", detail)
            .put("upiTxnRef", upiTxnRef)
            .toString()

        executor.execute {
            val raw = httpPost("${PaymentPurchaseSupport.BASE_API_URL}/api/payments/signal", body)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                val parsed = raw?.let { UpiPaymentHelper.parseOrderStatusJson(it) }
                if (parsed != null) {
                    currentOrder = parsed
                    renderOrderStatus(parsed)
                }
            }
        }
    }

    private fun fetchOrderStatus(orderId: String) {
        val deviceId = ActivationManager.getStableDeviceId(this)
        val url = "${PaymentPurchaseSupport.BASE_API_URL}/api/payments/status?orderId=$orderId&deviceId=$deviceId"
        executor.execute {
            val raw = httpGet(url)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                val parsed = raw?.let { UpiPaymentHelper.parseOrderStatusJson(it) } ?: return@runOnUiThread
                currentOrder = parsed
                renderOrderStatus(parsed)
            }
        }
    }

    private fun uploadPaymentScreenshot(uri: Uri) {
        val orderId = activeOrderId ?: currentOrder?.orderId ?: return
        uploadInProgress = true
        uploadScreenshotButton.isEnabled = false
        uploadScreenshotButton.text = "UPLOADING SCREENSHOT..."

        val deviceId = ActivationManager.getStableDeviceId(this)
        executor.execute {
            val encoded = encodeImageForUpload(uri)
            if (encoded == null) {
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    uploadInProgress = false
                    uploadScreenshotButton.isEnabled = true
                    uploadScreenshotButton.text = "UPLOAD PAYMENT SCREENSHOT"
                    toast("Could not read selected image file")
                }
                return@execute
            }

            val payload = JSONObject()
                .put("orderId", orderId)
                .put("deviceId", deviceId)
                .put("imageBase64", encoded)
                .toString()

            val raw = httpPost("${PaymentPurchaseSupport.BASE_API_URL}/api/payments/upload", payload)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                uploadInProgress = false
                uploadScreenshotButton.isEnabled = true
                uploadScreenshotButton.text = "UPLOAD PAYMENT SCREENSHOT"

                val parsed = raw?.let { UpiPaymentHelper.parseOrderStatusJson(it) }
                val err = try {
                    JSONObject(raw.orEmpty()).optString("error", "")
                } catch (_: Exception) {
                    ""
                }

                if (parsed != null && err.isBlank()) {
                    currentOrder = parsed
                    renderOrderStatus(parsed)
                    toast("Payment screenshot submitted for verification")
                } else {
                    toast(err.ifBlank { "Screenshot upload failed. Check connection and try again." })
                }
            }
        }
    }

    private fun encodeImageForUpload(uri: Uri): String? {
        return try {
            val rawBytes = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: return null
            if (rawBytes.isEmpty()) return null
            val uploadBytes = if (rawBytes.size <= MAX_UPLOAD_BYTES) {
                rawBytes
            } else {
                val bmp = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size) ?: return null
                val out = ByteArrayOutputStream()
                var quality = 85
                bmp.compress(Bitmap.CompressFormat.JPEG, quality, out)
                while (out.size() > MAX_UPLOAD_BYTES && quality > 40) {
                    out.reset()
                    quality -= 15
                    bmp.compress(Bitmap.CompressFormat.JPEG, quality, out)
                }
                bmp.recycle()
                out.toByteArray()
            }
            "data:image/jpeg;base64," + Base64.encodeToString(uploadBytes, Base64.NO_WRAP)
        } catch (_: Exception) {
            null
        }
    }

    private fun updateQrVisibility() {
        val payload = currentOrder?.let { it.qrPayload.ifBlank { it.upiUri } }.orEmpty()
        val hasQr = payload.isNotBlank() && currentOrder?.paymentStatus != "Successful"
        toggleQrButton.visibility = if (hasQr) View.VISIBLE else View.GONE
        if (hasQr && qrExpanded) {
            if (renderedQrPayload != payload) {
                val bmp = generateQrBitmap(payload, dp(220).coerceAtLeast(420))
                if (bmp != null) {
                    qrImageView.setImageBitmap(bmp)
                    renderedQrPayload = payload
                }
            }
            val sym = if (currentOrder?.currency.equals("USD", ignoreCase = true)) "$" else "₹"
            qrCaptionText.text = "Scan to pay $sym${currentOrder?.amount ?: 0} • Remark: ${currentOrder?.uniqueRemark.orEmpty()}"
            qrCodeCard.visibility = View.VISIBLE
            toggleQrButton.text = "HIDE UPI QR CODE"
        } else {
            qrCodeCard.visibility = View.GONE
            toggleQrButton.text = "SHOW UPI QR CODE"
        }
    }

    private fun generateQrBitmap(content: String, sizePx: Int): Bitmap? {
        return try {
            val hints = mapOf(
                EncodeHintType.MARGIN to 1
            )
            val matrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, sizePx, sizePx, hints)
            val w = matrix.width
            val h = matrix.height
            val pixels = IntArray(w * h)
            for (y in 0 until h) {
                val offset = y * w
                for (x in 0 until w) {
                    pixels[offset + x] = if (matrix[x, y]) Color.BLACK else Color.WHITE
                }
            }
            Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).apply {
                setPixels(pixels, 0, w, 0, 0, w, h)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun renderOrderStatus(order: PaymentOrderSnapshot) {
        val sym = if (order.currency.equals("USD", ignoreCase = true)) "$" else "₹"
        orderSummaryText.text = buildString {
            if (order.paymentTrackingId.isNotBlank()) {
                appendLine("Payment Tracking ID: ${order.paymentTrackingId}")
            }
            appendLine("Order ID: ${order.orderId}")
            appendLine("Package: ${order.packageName} (${order.durationDays} days)")
            appendLine("Amount: $sym${order.amount} ${order.currency}")
            if (order.uniqueRemark.isNotBlank()) {
                appendLine("Unique Payment Remark: ${order.uniqueRemark}")
            }
            val recvNameLabel = if (order.recipientName.isNotBlank()) order.recipientName else "UPI NAME VERIFICATION UNAVAILABLE"
            appendLine("Method: ${UpiPaymentHelper.methodDisplayName(order.paymentMethod)} → ${order.recipientUpi} ($recvNameLabel)")
            if (order.upiTxnRef.isNotBlank()) {
                appendLine("Ref/UTR: ${order.upiTxnRef}")
            }
            append("Activation Status: ${order.activationStatus}")
        }

        copyUpiIdButton.visibility = if (order.recipientUpi.isNotBlank()) View.VISIBLE else View.GONE
        copyRemarkButton.visibility = if (order.uniqueRemark.isNotBlank()) View.VISIBLE else View.GONE
        updateQrVisibility()

        when {
            order.paymentStatus == "Successful" -> {
                paymentStatusBadge.text = "● PAYMENT STATUS: SUCCESSFUL (ADMIN CONFIRMED)"
                paymentStatusBadge.setTextColor(green)
                paymentStatusBadge.background = roundedBg(0xFF0A2A22.toInt(), 10, green, 1)

                clientSignalNotice.text =
                    "Main Admin confirmed your payment and authorized your Activation Key."
                clientSignalNotice.setTextColor(green)

                val key = order.activationKey.orEmpty()
                if (key.isNotBlank()) {
                    issuedKeyBox.visibility = View.VISIBLE
                    issuedKeyValueText.text = key
                    ActivationManager.setPendingPurchasedKey(this, key)
                    UpiPaymentHelper.clearActiveOrder(this)
                    PaymentSignalBridge.clearAll()
                    setResult(
                        Activity.RESULT_OK,
                        Intent().putExtra(PaymentPurchaseSupport.EXTRA_PURCHASED_KEY, key)
                    )
                }
                retryOrderButton.visibility = View.GONE
                uploadScreenshotButton.visibility = View.GONE
            }
            order.paymentStatus == "Cancelled" -> {
                paymentStatusBadge.text = "● PAYMENT STATUS: CANCELLED"
                paymentStatusBadge.setTextColor(amber)
                paymentStatusBadge.background = roundedBg(0xFF292010.toInt(), 10, amber, 1)

                clientSignalNotice.text =
                    "Detected Signal: Cancelled (${order.clientSignalSource.ifBlank { "UPI_INTENT" }}). No key issued. Tap Open UPI App or Start New Order."
                clientSignalNotice.setTextColor(amber)
                issuedKeyBox.visibility = View.GONE
                retryOrderButton.visibility = View.VISIBLE
                uploadScreenshotButton.visibility = View.GONE
            }
            order.paymentStatus == "Failed" -> {
                paymentStatusBadge.text = "● PAYMENT STATUS: FAILED"
                paymentStatusBadge.setTextColor(red)
                paymentStatusBadge.background = roundedBg(0xFF2B111C.toInt(), 10, red, 1)

                clientSignalNotice.text =
                    "Detected Signal: Failed (${order.clientSignalSource.ifBlank { "UPI_INTENT" }}). No key issued. Tap Open UPI App or Start New Order."
                clientSignalNotice.setTextColor(red)
                issuedKeyBox.visibility = View.GONE
                retryOrderButton.visibility = View.VISIBLE
                uploadScreenshotButton.visibility = View.GONE
            }
            else -> {
                paymentStatusBadge.text = "● PAYMENT STATUS: PENDING ADMIN CONFIRMATION"
                paymentStatusBadge.setTextColor(amber)
                paymentStatusBadge.background = roundedBg(0xFF292010.toInt(), 10, amber, 1)

                clientSignalNotice.text = when (order.clientSignal) {
                    PaymentPurchaseSupport.SIGNAL_DETECTED_SUCCESS ->
                        "Detected Client Signal: SUCCESS (${order.clientSignalSource}). Note: Phone screen/notification detection is NOT bank verification — your order stays Pending until Main Admin confirms receipt on ${order.recipientUpi} and generates your key."
                    else ->
                        "Pay using your chosen UPI app or scan the QR code above, then upload your screenshot or await Main Admin confirmation on ${order.recipientUpi}."
                }
                clientSignalNotice.setTextColor(cyan)
                issuedKeyBox.visibility = View.GONE
                retryOrderButton.visibility = View.VISIBLE
                uploadScreenshotButton.visibility = View.VISIBLE
            }
        }
    }

    private fun copyToClipboard(label: String, value: String) {
        try {
            val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
            cm.setPrimaryClip(ClipData.newPlainText(label, value))
        } catch (_: Exception) {
        }
    }

    private fun httpGet(urlStr: String): String? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 10000
                readTimeout = 12000
                useCaches = false
                setRequestProperty("Accept", "application/json")
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            stream?.use { BufferedReader(InputStreamReader(it, Charsets.UTF_8)).readText() }
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun httpPost(urlStr: String, body: String): String? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 12000
                readTimeout = 15000
                doOutput = true
                useCaches = false
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("Accept", "application/json")
            }
            conn.outputStream.use { out ->
                out.write(body.toByteArray(Charsets.UTF_8))
                out.flush()
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            stream?.use { BufferedReader(InputStreamReader(it, Charsets.UTF_8)).readText() }
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun makeText(
        value: String,
        size: Float,
        color: Int,
        bold: Boolean = false
    ): TextView {
        return TextView(this).apply {
            text = value
            textSize = size
            setTextColor(color)
            if (bold) typeface = Typeface.DEFAULT_BOLD
        }
    }

    private fun makeActionButton(
        label: String,
        bg: GradientDrawable,
        color: Int
    ): TextView {
        return TextView(this).apply {
            text = label
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(color)
            gravity = Gravity.CENTER
            background = bg
            setPadding(dp(12), dp(12), dp(12), dp(12))
            isClickable = true
            isFocusable = true
        }
    }

    private fun roundedBg(
        fill: Int,
        radiusDp: Int,
        stroke: Int = Color.TRANSPARENT,
        strokeDp: Int = 0
    ): GradientDrawable {
        return GradientDrawable().apply {
            setColor(fill)
            cornerRadius = dp(radiusDp).toFloat()
            if (strokeDp > 0) {
                setStroke(dp(strokeDp).coerceAtLeast(1), stroke)
            }
        }
    }

    private fun gradientBg(start: Int, end: Int, radiusDp: Int): GradientDrawable {
        return GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            intArrayOf(start, end)
        ).apply {
            cornerRadius = dp(radiusDp).toFloat()
        }
    }

    private fun addSpace(parent: LinearLayout, dpHeight: Int) {
        parent.addView(View(this), LinearLayout.LayoutParams(1, dp(dpHeight)))
    }

    private fun toast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_LONG).show()
    }
}
