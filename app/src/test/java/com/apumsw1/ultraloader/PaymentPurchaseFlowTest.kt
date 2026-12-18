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
            rawText = "Payment successful of ₹200 to Ultra Loader. UTR: 432198765432"
        )
        assertNotNull(validNotif)
        assertEquals(PaymentPurchaseSupport.SIGNAL_DETECTED_SUCCESS, validNotif!!.first)
        assertEquals("432198765432", validNotif.third)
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
              "packageId": "plan_7d",
              "packageName": "7 Days",
              "durationDays": 7,
              "amount": 200,
              "currency": "INR",
              "paymentMethod": "GPAY",
              "recipientUpi": "9339310095@ybl",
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
        assertFalse(pendingOrder.bankVerified)
        assertNull(pendingOrder.activationKey)

        val confirmedJson = """
            {
              "orderId": "ORD-TEST1",
              "packageId": "plan_7d",
              "packageName": "7 Days",
              "durationDays": 7,
              "amount": 200,
              "currency": "INR",
              "paymentMethod": "GPAY",
              "recipientUpi": "9339310095@ybl",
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
        assertTrue(confirmedOrder.adminConfirmed)
        assertEquals("UL-CONFIRMEDKEY123", confirmedOrder.activationKey)

        ActivationManager.setPendingPurchasedKey(context, confirmedOrder.activationKey!!)
        assertEquals("UL-CONFIRMEDKEY123", ActivationManager.peekPendingPurchasedKey(context))
        assertEquals("UL-CONFIRMEDKEY123", ActivationManager.consumePendingPurchasedKey(context))
        assertNull(ActivationManager.peekPendingPurchasedKey(context))
    }
}
