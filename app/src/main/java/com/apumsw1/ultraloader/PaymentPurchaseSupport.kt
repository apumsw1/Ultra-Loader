package com.apumsw1.ultraloader

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import org.json.JSONObject
import java.util.Locale

object PaymentPurchaseSupport {
    const val BASE_API_URL = "https://ultra-loader.ultraloader.workers.dev"
    const val WEB_CHECKOUT_URL = "https://ultra-loader.ultraloader.workers.dev"
    const val PACKAGE_PHONEPE = "com.phonepe.app"
    const val PACKAGE_GPAY = "com.google.android.apps.nbu.paisa.user"
    const val PACKAGE_PAYTM = "net.one97.paytm"
    const val PACKAGE_BHIM = "in.org.npci.upiapp"

    const val METHOD_PHONEPE = "PHONEPE"
    const val METHOD_GPAY = "GPAY"
    const val METHOD_PAYTM = "PAYTM"
    const val METHOD_BHIM = "BHIM"
    const val METHOD_UPI_OTHER = "UPI_OTHER"
    const val METHOD_QR_OTHER_PHONE = "QR_OTHER_PHONE"

    val SUPPORTED_UPI_PACKAGES = setOf(
        PACKAGE_PHONEPE,
        PACKAGE_GPAY,
        PACKAGE_PAYTM,
        PACKAGE_BHIM
    )

    const val SIGNAL_DETECTED_SUCCESS = "DETECTED_SUCCESS"
    const val SIGNAL_PENDING = "PENDING"
    const val SIGNAL_CANCELLED = "CANCELLED"
    const val SIGNAL_FAILED = "FAILED"

    const val PREFS_PURCHASE = "ultra_loader_purchase_v1"
    const val PREF_ACTIVE_ORDER_ID = "active_order_id"
    const val PREF_ACTIVE_ORDER_METHOD = "active_order_method"
    const val EXTRA_PURCHASED_KEY = "purchased_activation_key"
}

data class StorePackage(
    val id: String,
    val name: String,
    val description: String,
    val currency: String,
    val durationDays: Int,
    val durationMinutes: Int,
    val price: Int
) {
    fun currencySymbol(): String = if (currency.equals("USD", ignoreCase = true)) "$" else "₹"
}

data class PackageCatalogSnapshot(
    val version: Int,
    val updatedAt: String,
    val upiConfigured: Boolean,
    val upiId: String,
    val payeeName: String,
    val upiVerificationStatus: String,
    val packages: List<StorePackage>
)

data class PaymentOrderSnapshot(
    val orderId: String,
    val paymentTrackingId: String,
    val trackingStatus: String,
    val packageId: String,
    val packageName: String,
    val durationDays: Int,
    val amount: Int,
    val currency: String,
    val paymentMethod: String,
    val recipientUpi: String,
    val recipientName: String,
    val uniqueRemark: String,
    val paymentStatus: String,
    val activationStatus: String,
    val clientSignal: String,
    val clientSignalSource: String,
    val clientSignalDetail: String,
    val upiTxnRef: String,
    val bankVerified: Boolean,
    val adminConfirmed: Boolean,
    val awaitingAdminConfirmation: Boolean,
    val activationKey: String?,
    val upiUri: String,
    val qrPayload: String = ""
)

data class DetectedPaymentSignal(
    val orderId: String,
    val signal: String,
    val source: String,
    val detail: String,
    val upiTxnRef: String,
    val detectedAtMs: Long
)

object PaymentSignalBridge {
    private const val DEFAULT_ARM_DURATION_MS = 10 * 60_000L

    @Volatile
    private var armedOrderId: String? = null

    @Volatile
    private var armedMethod: String? = null

    @Volatile
    private var armedExpectedAmount: Int = 0

    @Volatile
    private var armedUntilMs: Long = 0L

    @Volatile
    private var pendingSignal: DetectedPaymentSignal? = null

    fun arm(
        orderId: String,
        expectedAmount: Int,
        method: String,
        durationMs: Long = DEFAULT_ARM_DURATION_MS
    ) {
        if (orderId.isBlank()) return
        armedOrderId = orderId
        armedExpectedAmount = expectedAmount
        armedMethod = method
        armedUntilMs = System.currentTimeMillis() + durationMs.coerceAtLeast(10_000L)
        pendingSignal = null
    }

    fun disarm() {
        armedOrderId = null
        armedMethod = null
        armedExpectedAmount = 0
        armedUntilMs = 0L
    }

    fun isArmed(nowMs: Long = System.currentTimeMillis()): Boolean {
        val id = armedOrderId ?: return false
        if (id.isBlank() || nowMs > armedUntilMs) {
            disarm()
            return false
        }
        return true
    }

    fun activeOrderId(): String? = if (isArmed()) armedOrderId else null

    fun activeMethod(): String? = if (isArmed()) armedMethod else null

    fun recordSignal(
        signal: String,
        source: String,
        detail: String,
        upiTxnRef: String = "",
        nowMs: Long = System.currentTimeMillis()
    ): Boolean {
        val orderId = activeOrderId() ?: return false
        val normalizedSignal = signal.trim().uppercase(Locale.US)
        if (normalizedSignal !in setOf(
                PaymentPurchaseSupport.SIGNAL_DETECTED_SUCCESS,
                PaymentPurchaseSupport.SIGNAL_PENDING,
                PaymentPurchaseSupport.SIGNAL_CANCELLED,
                PaymentPurchaseSupport.SIGNAL_FAILED
            )
        ) {
            return false
        }
        val cleanRef = upiTxnRef.trim().take(120)
        pendingSignal = DetectedPaymentSignal(
            orderId = orderId,
            signal = normalizedSignal,
            source = source.trim().take(60),
            detail = detail.trim().take(360),
            upiTxnRef = cleanRef,
            detectedAtMs = nowMs
        )
        return true
    }

    fun consumePendingSignal(): DetectedPaymentSignal? {
        val current = pendingSignal ?: return null
        pendingSignal = null
        return current
    }

    fun peekPendingSignal(): DetectedPaymentSignal? = pendingSignal

    fun clearAll() {
        disarm()
        pendingSignal = null
    }
}

object UpiPaymentHelper {

    private val PIN_OR_SENSITIVE_PATTERN = Regex(
        """\b(upi\s*pin|mpin|enter\s*pin|passcode|password|otp|one\s*time\s*password|cvv)\b""",
        RegexOption.IGNORE_CASE
    )

    private val UTR_PATTERN = Regex(
        """(?:utr|txn\s*id|txn\s*ref|ref(?:erence)?\s*(?:no|id)?|transaction\s*id)\s*[:#-]?\s*([A-Za-z0-9]{8,30})""",
        RegexOption.IGNORE_CASE
    )

    fun parsePackageCatalogJson(rawJson: String): PackageCatalogSnapshot? {
        return try {
            val root = JSONObject(rawJson)
            if (!root.optBoolean("ok", false)) return null
            val arr = root.optJSONArray("packages") ?: return null
            val list = mutableListOf<StorePackage>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                if (!obj.optBoolean("active", true)) continue
                val id = obj.optString("id", "").trim()
                val name = obj.optString("name", "").trim()
                if (id.isBlank() || name.isBlank()) continue
                list.add(
                    StorePackage(
                        id = id,
                        name = name,
                        description = obj.optString("description", "").trim(),
                        currency = obj.optString("currency", "INR").trim().ifBlank { "INR" },
                        durationDays = obj.optInt("durationDays", 1).coerceAtLeast(1),
                        durationMinutes = obj.optInt("durationMinutes", 1440).coerceAtLeast(1),
                        price = obj.optInt("price", 0).coerceAtLeast(0)
                    )
                )
            }
            val parsedUpiId = root.optString("upiId", "").trim()
            val configured = if (root.has("upiConfigured")) {
                root.optBoolean("upiConfigured", false) && parsedUpiId.isNotBlank()
            } else {
                parsedUpiId.isNotBlank()
            }
            PackageCatalogSnapshot(
                version = root.optInt("version", 1),
                updatedAt = root.optString("updatedAt", ""),
                upiConfigured = configured,
                upiId = if (configured) parsedUpiId else "",
                payeeName = if (configured) root.optString("payeeName", "").trim() else "",
                upiVerificationStatus = root.optString(
                    "upiVerificationStatus",
                    if (configured) "UNVERIFIED" else "UNCONFIGURED"
                ).trim(),
                packages = list
            )
        } catch (_: Exception) {
            null
        }
    }

    fun parseOrderStatusJson(rawJson: String): PaymentOrderSnapshot? {
        return try {
            val obj = JSONObject(rawJson)
            val orderId = obj.optString("orderId", "").trim()
            if (orderId.isBlank()) return null
            val rawKey = if (obj.isNull("activationKey")) "" else obj.optString("activationKey", "")
            val rawTrack = if (obj.isNull("paymentTrackingId")) "" else obj.optString("paymentTrackingId", "")
            PaymentOrderSnapshot(
                orderId = orderId,
                paymentTrackingId = rawTrack.trim().takeIf { it != "null" }.orEmpty(),
                trackingStatus = obj.optString("trackingStatus", obj.optString("verificationStatus", "")).trim(),
                packageId = obj.optString("packageId", ""),
                packageName = obj.optString("packageName", ""),
                durationDays = obj.optInt("durationDays", 0),
                amount = obj.optInt("amount", 0),
                currency = obj.optString("currency", "INR").ifBlank { "INR" },
                paymentMethod = obj.optString("paymentMethod", ""),
                recipientUpi = obj.optString("recipientUpi", "").trim(),
                recipientName = obj.optString("recipientName", "").trim(),
                uniqueRemark = obj.optString("uniqueRemark", "").trim(),
                paymentStatus = obj.optString("paymentStatus", "Pending"),
                activationStatus = obj.optString("activationStatus", "Pending"),
                clientSignal = obj.optString("clientSignal", "NONE"),
                clientSignalSource = obj.optString("clientSignalSource", ""),
                clientSignalDetail = obj.optString("clientSignalDetail", ""),
                upiTxnRef = obj.optString("upiTxnRef", obj.optString("transactionId", "")),
                bankVerified = obj.optBoolean("bankVerified", false),
                adminConfirmed = obj.optBoolean("adminConfirmed", false),
                awaitingAdminConfirmation = obj.optBoolean("awaitingAdminConfirmation", true),
                activationKey = rawKey.trim().takeIf { it.isNotBlank() && it != "null" },
                upiUri = obj.optString("upiUri", ""),
                qrPayload = obj.optString("qrPayload", obj.optString("upiUri", ""))
            )
        } catch (_: Exception) {
            null
        }
    }

    fun parseUpiActivityResult(
        resultCode: Int,
        responseString: String?,
        statusExtra: String? = null,
        txnRefExtra: String? = null,
        approvalRefExtra: String? = null
    ): Triple<String, String, String> {
        val kv = mutableMapOf<String, String>()
        val raw = responseString.orEmpty().trim()
        if (raw.isNotBlank()) {
            raw.split('&').forEach { pair ->
                val idx = pair.indexOf('=')
                if (idx > 0) {
                    val k = pair.substring(0, idx).trim().lowercase(Locale.US)
                    val v = Uri.decode(pair.substring(idx + 1).trim())
                    kv[k] = v
                }
            }
        }

        val resolvedStatus = (kv["status"] ?: statusExtra.orEmpty()).trim().uppercase(Locale.US)
        val txnRef = (kv["txnref"] ?: kv["txnid"] ?: kv["approvalrefno"] ?: txnRefExtra ?: approvalRefExtra)
            .orEmpty()
            .trim()
            .take(120)

        val signal = when {
            resolvedStatus in setOf("SUCCESS", "COMPLETED") -> PaymentPurchaseSupport.SIGNAL_DETECTED_SUCCESS
            resolvedStatus in setOf("SUBMITTED", "PENDING", "INPROGRESS", "IN_PROGRESS") -> PaymentPurchaseSupport.SIGNAL_PENDING
            resolvedStatus in setOf("FAILURE", "FAILED", "DECLINED") -> PaymentPurchaseSupport.SIGNAL_FAILED
            resolvedStatus in setOf("CANCELLED", "CANCELED", "ABORTED") -> PaymentPurchaseSupport.SIGNAL_CANCELLED
            resultCode == Activity.RESULT_CANCELED && raw.isBlank() -> PaymentPurchaseSupport.SIGNAL_CANCELLED
            resultCode == Activity.RESULT_OK && raw.isNotBlank() -> PaymentPurchaseSupport.SIGNAL_PENDING
            else -> PaymentPurchaseSupport.SIGNAL_PENDING
        }

        val detail = when (signal) {
            PaymentPurchaseSupport.SIGNAL_DETECTED_SUCCESS ->
                "UPI app returned SUCCESS signal (not bank verification; awaiting Main Admin confirmation)"
            PaymentPurchaseSupport.SIGNAL_CANCELLED ->
                "Payment was cancelled in UPI app before completion"
            PaymentPurchaseSupport.SIGNAL_FAILED ->
                "UPI app returned payment FAILED status"
            else ->
                "UPI app returned Pending/Unconfirmed state"
        }

        return Triple(signal, detail, txnRef)
    }

    fun classifyUpiTextSignal(
        pkg: String,
        rawText: String,
        expectedOrderId: String? = null
    ): Triple<String, String, String>? {
        if (pkg !in PaymentPurchaseSupport.SUPPORTED_UPI_PACKAGES) {
            return null
        }
        val cleanText = rawText.trim()
        if (cleanText.isBlank()) return null

        // Never capture PIN, MPIN, OTP, or password text
        if (PIN_OR_SENSITIVE_PATTERN.containsMatchIn(cleanText)) {
            return null
        }

        val lower = cleanText.lowercase(Locale.ROOT)
        val utr = UTR_PATTERN.find(cleanText)?.groupValues?.getOrNull(1).orEmpty()

        val hasCancelCue = lower.contains("payment cancelled") ||
            lower.contains("payment canceled") ||
            lower.contains("transaction cancelled") ||
            lower.contains("transaction canceled") ||
            lower.contains("cancelled by user")
        if (hasCancelCue) {
            return Triple(
                PaymentPurchaseSupport.SIGNAL_CANCELLED,
                cleanText.take(220),
                utr
            )
        }

        val hasFailureCue = lower.contains("payment failed") ||
            lower.contains("transaction failed") ||
            lower.contains("payment declined") ||
            lower.contains("payment unsuccessful") ||
            lower.contains("could not complete payment")
        if (hasFailureCue) {
            return Triple(
                PaymentPurchaseSupport.SIGNAL_FAILED,
                cleanText.take(220),
                utr
            )
        }

        val hasPendingCue = lower.contains("payment pending") ||
            lower.contains("payment processing") ||
            lower.contains("awaiting bank") ||
            lower.contains("processing your payment")
        if (hasPendingCue) {
            return Triple(
                PaymentPurchaseSupport.SIGNAL_PENDING,
                cleanText.take(220),
                utr
            )
        }

        val hasSuccessCue = lower.contains("payment successful") ||
            lower.contains("paid successfully") ||
            lower.contains("transaction successful") ||
            lower.contains("payment complete") ||
            lower.contains("money sent") ||
            (!expectedOrderId.isNullOrBlank() && lower.contains(expectedOrderId.lowercase(Locale.ROOT)) && lower.contains("success"))
        if (hasSuccessCue) {
            return Triple(
                PaymentPurchaseSupport.SIGNAL_DETECTED_SUCCESS,
                cleanText.take(220),
                utr
            )
        }

        return null
    }

    fun isPackageInstalled(context: Context, packageName: String): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.packageManager.getPackageInfo(
                    packageName,
                    PackageManager.PackageInfoFlags.of(0L)
                )
            } else {
                @Suppress("DEPRECATION")
                context.packageManager.getPackageInfo(packageName, 0)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    fun hasAnyUpiAppInstalled(context: Context): Boolean {
        return try {
            val probe = Intent(Intent.ACTION_VIEW, Uri.parse("upi://pay"))
            val matches = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.packageManager.queryIntentActivities(
                    probe,
                    PackageManager.ResolveInfoFlags.of(0L)
                )
            } else {
                @Suppress("DEPRECATION")
                context.packageManager.queryIntentActivities(probe, 0)
            }
            matches.isNotEmpty()
        } catch (_: Exception) {
            false
        }
    }

    fun targetPackageForMethod(paymentMethod: String): String {
        return when (paymentMethod.trim().uppercase(Locale.US)) {
            PaymentPurchaseSupport.METHOD_PHONEPE -> PaymentPurchaseSupport.PACKAGE_PHONEPE
            PaymentPurchaseSupport.METHOD_GPAY -> PaymentPurchaseSupport.PACKAGE_GPAY
            PaymentPurchaseSupport.METHOD_PAYTM -> PaymentPurchaseSupport.PACKAGE_PAYTM
            PaymentPurchaseSupport.METHOD_BHIM -> PaymentPurchaseSupport.PACKAGE_BHIM
            else -> ""
        }
    }

    fun methodDisplayName(paymentMethod: String): String {
        return when (paymentMethod.trim().uppercase(Locale.US)) {
            PaymentPurchaseSupport.METHOD_PHONEPE -> "PhonePe"
            PaymentPurchaseSupport.METHOD_GPAY -> "Google Pay"
            PaymentPurchaseSupport.METHOD_PAYTM -> "Paytm"
            PaymentPurchaseSupport.METHOD_BHIM -> "BHIM UPI"
            PaymentPurchaseSupport.METHOD_UPI_OTHER -> "Other UPI App"
            PaymentPurchaseSupport.METHOD_QR_OTHER_PHONE -> "Scan QR Code"
            else -> "UPI App"
        }
    }

    fun isDirectAppMethod(paymentMethod: String): Boolean {
        return !paymentMethod.trim().equals(PaymentPurchaseSupport.METHOD_QR_OTHER_PHONE, ignoreCase = true)
    }

    fun notificationSourceForPackage(pkg: String): String {
        return when (pkg) {
            PaymentPurchaseSupport.PACKAGE_PHONEPE -> "PHONEPE_NOTIFICATION"
            PaymentPurchaseSupport.PACKAGE_GPAY -> "GPAY_NOTIFICATION"
            PaymentPurchaseSupport.PACKAGE_PAYTM -> "PAYTM_NOTIFICATION"
            PaymentPurchaseSupport.PACKAGE_BHIM -> "BHIM_NOTIFICATION"
            else -> "UPI_NOTIFICATION"
        }
    }

    fun screenSourceForPackage(pkg: String): String {
        return when (pkg) {
            PaymentPurchaseSupport.PACKAGE_PHONEPE -> "PHONEPE_SCREEN_SIGNAL"
            PaymentPurchaseSupport.PACKAGE_GPAY -> "GPAY_SCREEN_SIGNAL"
            PaymentPurchaseSupport.PACKAGE_PAYTM -> "PAYTM_SCREEN_SIGNAL"
            PaymentPurchaseSupport.PACKAGE_BHIM -> "BHIM_SCREEN_SIGNAL"
            else -> "UPI_SCREEN_SIGNAL"
        }
    }

    fun buildSafeUpiIntent(upiUri: String, paymentMethod: String): Intent {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(upiUri))
        val targetPkg = targetPackageForMethod(paymentMethod)
        if (targetPkg.isNotBlank()) {
            intent.setPackage(targetPkg)
        }
        return intent
    }

    fun saveActiveOrder(context: Context, orderId: String, method: String) {
        context.getSharedPreferences(PaymentPurchaseSupport.PREFS_PURCHASE, Context.MODE_PRIVATE)
            .edit()
            .putString(PaymentPurchaseSupport.PREF_ACTIVE_ORDER_ID, orderId)
            .putString(PaymentPurchaseSupport.PREF_ACTIVE_ORDER_METHOD, method)
            .apply()
    }

    fun loadActiveOrderId(context: Context): String? {
        return context.getSharedPreferences(PaymentPurchaseSupport.PREFS_PURCHASE, Context.MODE_PRIVATE)
            .getString(PaymentPurchaseSupport.PREF_ACTIVE_ORDER_ID, null)
            ?.takeIf { it.isNotBlank() }
    }

    fun clearActiveOrder(context: Context) {
        context.getSharedPreferences(PaymentPurchaseSupport.PREFS_PURCHASE, Context.MODE_PRIVATE)
            .edit()
            .remove(PaymentPurchaseSupport.PREF_ACTIVE_ORDER_ID)
            .remove(PaymentPurchaseSupport.PREF_ACTIVE_ORDER_METHOD)
            .apply()
    }
}
