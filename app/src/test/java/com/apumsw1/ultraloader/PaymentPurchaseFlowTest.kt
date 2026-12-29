package com.apumsw1.ultraloader

import android.app.Activity
import android.content.Context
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
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class PaymentPurchaseFlowTest {

    private lateinit var context: Context

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        PaymentSignalBridge.clearAll()
        UpiPaymentHelper.clearActiveOrder(context)
        ActivationManager.consumePendingPurchasedKey(context)
    }

    @After
    fun tearDown() {
        PaymentSignalBridge.clearAll()
        UpiPaymentHelper.clearActiveOrder(context)
        ActivationManager.consumePendingPurchasedKey(context)
    }

    @Test
    fun parsesLivePackageCatalogAndRespectsActiveFilter() {
        val raw = """
            {
              "ok": true,
              "version": 4,
              "updatedAt": "2026-12-17T00:00:00Z",
              "upiId": "9339310095@ybl",
              "packages": [
                {
                  "id": "plan_7d",
                  "name": "7 Days Pro",
                  "description": "Fast VPN + Portal",
                  "currency": "INR",
                  "durationDays": 7,
                  "durationMinutes": 10080,
                  "price": 200,
                  "active": true
                },
                {
                  "id": "plan_old",
                  "name": "Hidden",
                  "durationDays": 1,
                  "durationMinutes": 1440,
                  "price": 10,
                  "active": false
                }
              ]
            }
        """.trimIndent()

        val catalog = UpiPaymentHelper.parsePackageCatalogJson(raw)
        assertNotNull(catalog)
        assertEquals(4, catalog!!.version)
        assertEquals("9339310095@ybl", catalog.upiId)
        assertEquals(1, catalog.packages.size)
        assertEquals("7 Days Pro", catalog.packages[0].name)
        assertEquals(200, catalog.packages[0].price)
        assertEquals("₹", catalog.packages[0].currencySymbol())
    }

    @Test
    fun parsesUpiIntentResponsesAndDistinguishesSuccessSignalCancelledFailedPending() {
        val successRes = UpiPaymentHelper.parseUpiActivityResult(
            resultCode = Activity.RESULT_OK,
            responseString = "txnId=TXN999&responseCode=00&Status=SUCCESS&txnRef=UTR1234567890"
        )
        assertEquals(PaymentPurchaseSupport.SIGNAL_DETECTED_SUCCESS, successRes.first)
        assertTrue(successRes.second.contains("not bank verification", ignoreCase = true))
        assertEquals("UTR1234567890", successRes.third)

        val cancelledRes = UpiPaymentHelper.parseUpiActivityResult(
            resultCode = Activity.RESULT_CANCELED,
            responseString = ""
        )
        assertEquals(PaymentPurchaseSupport.SIGNAL_CANCELLED, cancelledRes.first)

        val failedRes = UpiPaymentHelper.parseUpiActivityResult(
            resultCode = Activity.RESULT_OK,
            responseString = "Status=FAILURE&txnRef=FAIL01"
        )
        assertEquals(PaymentPurchaseSupport.SIGNAL_FAILED, failedRes.first)

        val submittedRes = UpiPaymentHelper.parseUpiActivityResult(
            resultCode = Activity.RESULT_OK,
            responseString = "Status=SUBMITTED&txnRef=PEND01"
        )
        assertEquals(PaymentPurchaseSupport.SIGNAL_PENDING, submittedRes.first)
    }

    @Test
    fun passiveSignalClassifierIgnoresSensitivePinOtpTextAndOnlyAcceptsPhonePeOrGpay() {
        assertNull(
            UpiPaymentHelper.classifyUpiTextSignal(
                pkg = "com.some.other.app",
                rawText = "Payment successful ₹200"
            )
        )
        assertNull(
            UpiPaymentHelper.classifyUpiTextSignal(
                pkg = PaymentPurchaseSupport.PACKAGE_PHONEPE,
                rawText = "Enter UPI PIN to approve payment successful"
            )
        )
        assertNull(
            UpiPaymentHelper.classifyUpiTextSignal(
                pkg = PaymentPurchaseSupport.PACKAGE_GPAY,
                rawText = "Enter OTP for transaction successful"
            )
        )

        val validNotif = UpiPaymentHelper.classifyUpiTextSignal(
            pkg = PaymentPurchaseSupport.PACKAGE_PHONEPE,
            rawText = "Payment successful of ₹200. UTR: 432198765432"
        )
        assertNotNull(validNotif)
        assertEquals(PaymentPurchaseSupport.SIGNAL_DETECTED_SUCCESS, validNotif!!.first)
        assertEquals("432198765432", validNotif.third)
    }

    @Test
    fun packageCatalogHandlesUnconfiguredUpiWithoutHardcodedFallback() {
        val unconfiguredRaw = """
            {
              "ok": true,
              "version": 2,
              "updatedAt": "2026-12-20T00:00:00Z",
              "upiConfigured": false,
              "upiId": "",
              "payeeName": "",
              "upiVerificationStatus": "UNCONFIGURED",
              "packages": []
            }
        """.trimIndent()
        val uncfg = UpiPaymentHelper.parsePackageCatalogJson(unconfiguredRaw)!!
        assertFalse(uncfg.upiConfigured)
        assertEquals("", uncfg.upiId)
        assertEquals("UNCONFIGURED", uncfg.upiVerificationStatus)

        val configuredRaw = """
            {
              "ok": true,
              "version": 3,
              "updatedAt": "2026-12-20T00:05:00Z",
              "upiConfigured": true,
              "upiId": "merchant@okicici",
              "payeeName": "Verified Store",
              "upiVerificationStatus": "VERIFIED",
              "packages": []
            }
        """.trimIndent()
        val cfg = UpiPaymentHelper.parsePackageCatalogJson(configuredRaw)!!
        assertTrue(cfg.upiConfigured)
        assertEquals("merchant@okicici", cfg.upiId)
        assertEquals("Verified Store", cfg.payeeName)
        assertEquals("VERIFIED", cfg.upiVerificationStatus)
    }

    @Test
    fun paymentSignalBridgeRequiresArmedOrder() {
        assertFalse(
            PaymentSignalBridge.recordSignal(
                signal = PaymentPurchaseSupport.SIGNAL_DETECTED_SUCCESS,
                source = "PHONEPE_NOTIFICATION",
                detail = "Paid ₹200"
            )
        )

        PaymentSignalBridge.arm("ORD-ABC123", 200, PaymentPurchaseSupport.METHOD_PHONEPE)
        assertTrue(PaymentSignalBridge.isArmed())
        assertTrue(
            PaymentSignalBridge.recordSignal(
                signal = PaymentPurchaseSupport.SIGNAL_DETECTED_SUCCESS,
                source = "PHONEPE_NOTIFICATION",
                detail = "Paid ₹200",
                upiTxnRef = "UTR99887766"
            )
        )

        val consumed = PaymentSignalBridge.consumePendingSignal()
        assertNotNull(consumed)
        assertEquals("ORD-ABC123", consumed!!.orderId)
        assertEquals("UTR99887766", consumed.upiTxnRef)
        assertNull(PaymentSignalBridge.consumePendingSignal())
    }

    @Test
    fun orderStatusParserAndPendingPurchasedKeyHandoff() {
        val pendingJson = """
            {
              "orderId": "ORD-TEST1",
              "paymentTrackingId": "ULTX-99887766",
              "trackingStatus": "PENDING_PROVIDER_CONFIRMATION",
              "packageId": "plan_7d",
              "packageName": "7 Days",
              "durationDays": 7,
              "amount": 200,
              "currency": "INR",
              "paymentMethod": "GPAY",
              "recipientUpi": "merchant@okicici",
              "recipientName": "Verified Store",
              "uniqueRemark": "ULORDER-AB12CD34",
              "paymentStatus": "Pending",
              "activationStatus": "Pending",
              "clientSignal": "DETECTED_SUCCESS",
              "bankVerified": false,
              "adminConfirmed": false,
              "awaitingAdminConfirmation": true,
              "activationKey": null
            }
        """.trimIndent()

        val pendingOrder = UpiPaymentHelper.parseOrderStatusJson(pendingJson)!!
        assertEquals("Pending", pendingOrder.paymentStatus)
        assertEquals("ULTX-99887766", pendingOrder.paymentTrackingId)
        assertEquals("PENDING_PROVIDER_CONFIRMATION", pendingOrder.trackingStatus)
        assertEquals("ULORDER-AB12CD34", pendingOrder.uniqueRemark)
        assertEquals("Verified Store", pendingOrder.recipientName)
        assertFalse(pendingOrder.bankVerified)
        assertNull(pendingOrder.activationKey)

        val confirmedJson = """
            {
              "orderId": "ORD-TEST1",
              "paymentTrackingId": "ULTX-99887766",
              "trackingStatus": "ACTIVATION_KEY_GENERATED",
              "packageId": "plan_7d",
              "packageName": "7 Days",
              "durationDays": 7,
              "amount": 200,
              "currency": "INR",
              "paymentMethod": "GPAY",
              "recipientUpi": "merchant@okicici",
              "paymentStatus": "Successful",
              "activationStatus": "Pending",
              "clientSignal": "DETECTED_SUCCESS",
              "bankVerified": true,
              "adminConfirmed": true,
              "awaitingAdminConfirmation": false,
              "activationKey": "UL-CONFIRMEDKEY123"
            }
        """.trimIndent()

        val confirmedOrder = UpiPaymentHelper.parseOrderStatusJson(confirmedJson)!!
        assertEquals("Successful", confirmedOrder.paymentStatus)
        assertEquals("ACTIVATION_KEY_GENERATED", confirmedOrder.trackingStatus)
        assertTrue(confirmedOrder.adminConfirmed)
        assertEquals("UL-CONFIRMEDKEY123", confirmedOrder.activationKey)

        ActivationManager.setPendingPurchasedKey(context, confirmedOrder.activationKey!!)
        assertEquals("UL-CONFIRMEDKEY123", ActivationManager.peekPendingPurchasedKey(context))
        assertEquals("UL-CONFIRMEDKEY123", ActivationManager.consumePendingPurchasedKey(context))
        assertNull(ActivationManager.peekPendingPurchasedKey(context))
    }

    @Test
    fun supportsPaytmBhimOtherUpiAndQrPaymentMethods() {
        assertEquals(
            PaymentPurchaseSupport.PACKAGE_PAYTM,
            UpiPaymentHelper.targetPackageForMethod(PaymentPurchaseSupport.METHOD_PAYTM)
        )
        assertEquals(
            PaymentPurchaseSupport.PACKAGE_BHIM,
            UpiPaymentHelper.targetPackageForMethod(PaymentPurchaseSupport.METHOD_BHIM)
        )
        assertEquals(
            "",
            UpiPaymentHelper.targetPackageForMethod(PaymentPurchaseSupport.METHOD_UPI_OTHER)
        )
        assertEquals(
            "",
            UpiPaymentHelper.targetPackageForMethod(PaymentPurchaseSupport.METHOD_QR_OTHER_PHONE)
        )

        assertTrue(UpiPaymentHelper.isDirectAppMethod(PaymentPurchaseSupport.METHOD_PAYTM))
        assertTrue(UpiPaymentHelper.isDirectAppMethod(PaymentPurchaseSupport.METHOD_BHIM))
        assertTrue(UpiPaymentHelper.isDirectAppMethod(PaymentPurchaseSupport.METHOD_UPI_OTHER))
        assertFalse(UpiPaymentHelper.isDirectAppMethod(PaymentPurchaseSupport.METHOD_QR_OTHER_PHONE))

        val otherIntent = UpiPaymentHelper.buildSafeUpiIntent(
            "upi://pay?pa=merchant@okicici&am=200",
            PaymentPurchaseSupport.METHOD_UPI_OTHER
        )
        assertNull(otherIntent.`package`)

        val paytmIntent = UpiPaymentHelper.buildSafeUpiIntent(
            "upi://pay?pa=merchant@okicici&am=200",
            PaymentPurchaseSupport.METHOD_PAYTM
        )
        assertEquals(PaymentPurchaseSupport.PACKAGE_PAYTM, paytmIntent.`package`)

        val paytmSignal = UpiPaymentHelper.classifyUpiTextSignal(
            pkg = PaymentPurchaseSupport.PACKAGE_PAYTM,
            rawText = "Money sent ₹200. UTR: 556677889900"
        )
        assertNotNull(paytmSignal)
        assertEquals(PaymentPurchaseSupport.SIGNAL_DETECTED_SUCCESS, paytmSignal!!.first)
        assertEquals("556677889900", paytmSignal.third)

        val bhimSignal = UpiPaymentHelper.classifyUpiTextSignal(
            pkg = PaymentPurchaseSupport.PACKAGE_BHIM,
            rawText = "Transaction failed for ₹200"
        )
        assertNotNull(bhimSignal)
        assertEquals(PaymentPurchaseSupport.SIGNAL_FAILED, bhimSignal!!.first)
    }
}
