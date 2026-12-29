import { LOGIN_CYBER_CSS, LOGIN_BACKGROUND_HTML, LOGIN_HERO_AND_CARD_HTML, LOGIN_ANIMATION_JS } from "./login_ui.js";

export const ADMIN_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ULTRA LOADER</title>
<style>
*{box-sizing:border-box}
:root{
  --bg:#070d17;--panel:#101c2e;--card:#0a1524;--border:#263b5a;
  --accent:#58d9ff;--green:#199869;--green2:#62f3bd;--warn:#c77715;
  --danger:#c2374b;--text:#edf4ff;--muted:#9eb3cc;--side:#0c1728;
}
body{margin:0;background:var(--bg);color:var(--text);font:14px/1.45 system-ui,-apple-system,Arial,sans-serif}
a{color:var(--accent)}
.public-wrap{max-width:1060px;margin:18px auto;padding:12px}
h1{color:var(--accent);margin:0 0 4px}
h2,h3,h4{margin-top:0;color:#e7f4ff}
.panel{background:var(--panel);border:1px solid var(--border);border-radius:14px;padding:16px;margin:14px 0}
.item{padding:12px;margin:9px 0;background:var(--card);border:1px solid #2b4263;border-radius:10px;overflow-wrap:anywhere}
input,select,textarea{width:100%;padding:10px 11px;margin:6px 0;background:#071220;color:#fff;border:1px solid #3c5476;border-radius:8px;font:inherit}
input[type=checkbox]{width:18px;height:18px;accent-color:var(--accent);cursor:pointer;vertical-align:middle;margin:0}
label{display:block;margin-top:8px;color:#bdd1ea;font-weight:600;font-size:13px}
button,.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px 13px;margin:3px 4px 3px 0;background:#0788b5;color:#fff;border:0;border-radius:8px;font-weight:700;cursor:pointer;text-decoration:none;font-size:13px}
button:disabled{opacity:.55;cursor:not-allowed}
.danger{background:var(--danger)}
.secondary{background:#2d405b}
.green{background:var(--green)}
.wa-btn{background:#128c7e;color:#fff}
.wa-btn:hover{background:#17a595;color:#fff}
.warn{background:var(--warn)}
.hidden{display:none!important}
.muted{color:var(--muted);font-size:13px}
.msg{white-space:pre-wrap;color:var(--accent)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}
.kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:10px 0 18px}
.kpi{background:linear-gradient(180deg,#0f2036,#0a1524);border:1px solid #2a4366;border-radius:12px;padding:14px}
.kpi .val{font-size:26px;font-weight:800;color:var(--accent);margin-top:4px}
.kpi .lbl{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.4px}
.pkg-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin:10px 0}
.pkg-card{background:var(--card);border:2px solid #294162;border-radius:10px;padding:12px;cursor:pointer;transition:border-color .15s}
.pkg-card.selected{border-color:#21d49a;background:#0c2334}
.method-row{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}
.method-btn{background:#192b45;border:1px solid #355075;color:#e7f2ff;padding:8px 12px;border-radius:8px;cursor:pointer}
.method-btn.selected{background:#0b5d85;border-color:var(--accent);color:#fff}
.qr-box{background:#fff;color:#080e19;padding:14px;border-radius:12px;display:inline-block;text-align:center;margin:10px 0}
.key-box{background:#082722;border:2px solid #21d49a;border-radius:12px;padding:16px;margin:12px 0}
.badge{display:inline-block;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:700;background:#1e3350;color:#bce3ff}
.badge-warn{background:#4d340d;color:#ffd073}
.badge-ok{background:#104736;color:#62f3bd}
.badge-err{background:#4f1822;color:#ff9aa9}
.app-dl-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:14px}
.app-card{background:linear-gradient(180deg,#112036,#0b1626);border:1px solid #2f496e;border-radius:14px;padding:16px;display:flex;flex-direction:column;justify-content:space-between}
.app-head{display:flex;align-items:center;gap:12px;margin-bottom:10px}
.app-icon{width:48px;height:48px;border-radius:12px;background:#091423;border:1px solid #325079;display:flex;align-items:center;justify-content:center;flex-shrink:0}

/* Admin Shell Layout — Original Compact Vertical UI + Management Folders */
.admin-shell{display:flex;flex-direction:column;min-height:100vh}
.topbar{background:var(--side);border-bottom:1px solid var(--border);padding:12px 16px;position:sticky;top:0;z-index:30}
.topbar-inner{max-width:1060px;width:100%;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.topbar-left{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}
.topbar-brand{font-weight:800;font-size:17px;color:var(--accent);cursor:pointer;letter-spacing:.3px}
.breadcrumb{font-size:13px;color:var(--muted)}
.breadcrumb b{color:var(--accent)}
.admin-body{padding:12px;max-width:1060px;width:100%;margin:18px auto}
.dash-center{max-width:1060px;margin:0 auto}
.dash-menu-list{display:flex;flex-direction:column;gap:9px;margin:10px 0}
.dash-menu-card{width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;padding:13px 15px;margin:0;background:var(--card);border:1px solid #2b4263;border-radius:10px;color:var(--text);font-weight:400;cursor:pointer;transition:border-color .15s,background .15s}
.dash-menu-card:hover{border-color:var(--accent);background:#0f2036}
.dash-menu-left{display:flex;align-items:center;gap:12px;min-width:0;flex:1}
.dash-menu-icon{width:40px;height:40px;border-radius:10px;background:#071220;border:1px solid #2b4569;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.dash-menu-text{min-width:0;flex:1}
.dash-menu-title{font-size:15px;font-weight:700;color:#eef6ff;margin-bottom:2px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dash-menu-desc{font-size:13px;color:var(--muted);line-height:1.35}
.dash-menu-arrow{font-size:18px;font-weight:700;color:var(--accent);flex-shrink:0;padding-left:6px;display:inline-flex;align-items:center}
.page-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px}
.subtab-bar{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid #213756}
.subtab-btn{background:#102036;border:1px solid #2b4568;color:#c4daf3;padding:8px 12px;border-radius:8px;font-size:13px;font-weight:700;margin:0}
.subtab-btn:hover{background:#172d4c;color:#fff}
.subtab-btn.active{background:#0b5d85;border-color:var(--accent);color:#fff}
.toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}
.toolbar input,.toolbar select{width:auto;min-width:150px;flex:1;margin:0}
.bulk-bar{background:#0c2338;border:1px solid #2b5a82;border-radius:10px;padding:10px 12px;margin:10px 0;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.vlist{display:flex;flex-direction:column}
.item-top{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap}
.item-title{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.item-actions{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}
.pager{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-top:12px}
.modal-backdrop{position:fixed;inset:0;background:rgba(3,8,16,.78);z-index:60;display:flex;align-items:center;justify-content:center;padding:14px}
.modal-card{background:var(--panel);border:1px solid #355075;border-radius:14px;max-width:920px;width:100%;max-height:90vh;overflow:auto;padding:18px}
.shot-stage{position:relative;overflow:auto;max-height:460px;background:#050b14;border:1px solid #2c4364;border-radius:10px;padding:10px;text-align:center}
.shot-img{max-width:none;transform-origin:top left;border-radius:6px;transition:width .15s}
.progress-track{height:10px;background:#081220;border:1px solid #2d4364;border-radius:999px;overflow:hidden;margin:8px 0}
.progress-fill{height:100%;background:linear-gradient(90deg,#0788b5,#21d49a);width:0%;transition:width .15s}
.toast{position:fixed;bottom:20px;right:20px;background:#114a38;border:1px solid #21d49a;color:#eafff7;padding:11px 16px;border-radius:10px;font-weight:700;z-index:90;box-shadow:0 6px 20px rgba(0,0,0,.4)}
@media(max-width:640px){
  .admin-body{padding:10px}
  .dash-menu-card{padding:12px}
  .dash-menu-icon{width:36px;height:36px}
}
${LOGIN_CYBER_CSS}
</style>
</head>
<body class="ul-login-mode">
${LOGIN_BACKGROUND_HTML}

<div id="toastBox" class="toast hidden"></div>

<!-- ==========================================
     CUSTOMER-FACING PORTAL & LOGIN
=========================================== -->
<div id="publicWrap" class="public-wrap">
${LOGIN_HERO_AND_CARD_HTML}

  <!-- 2. UNIFIED ACTIVATION KEY & PAYMENT TRACKING CENTER -->
  <section id="activationSection" class="panel">
    <h2>Activation Key &amp; Payment Status Center</h2>
    <p class="muted">Enter your Activation Key (<code>UL-...</code>) or Payment Tracking ID (<code>ULTX-...</code>) to check live validity or payment status, or buy a new key below.</p>
    <div class="toolbar">
      <input id="pubCheckKeyInput" placeholder="Enter Activation Key (UL-...) or Payment Tracking ID (ULTX-...)">
      <button id="pubCheckStatusBtn" type="button" class="secondary" onclick="checkPublicKeyStatus()">CHECK STATUS</button>
      <button type="button" class="green" onclick="openPublicBuy()">BUY ACTIVATION KEY</button>
      <a id="actJoinWaBtn" data-wa-group-link="1" class="btn wa-btn" href="https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2" target="_blank" rel="noopener">SUPPORT / JOIN WHATSAPP GROUP</a>
    </div>
    <div id="pubKeyCheckResult" class="hidden"></div>

    <div id="publicBuy" class="hidden" style="margin-top:14px;border-top:1px solid #263b5a;padding-top:14px">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <div>
          <h3 style="margin:0">ULTRA LOADER &mdash; Buy Activation Key</h3>
          <p class="muted" style="margin:3px 0 0">Pay via UPI to <b id="pubUpiIdLabel">Checking active UPI...</b> <span id="pubPayeeNameLabel" class="muted"></span> or scan QR code.</p>
        </div>
        <button type="button" class="secondary" onclick="closePublicBuy()">Hide Buy Form</button>
      </div>

      <div id="pubUpiUnavailableAlert" class="item hidden" style="margin-top:10px;border-left:4px solid var(--danger);background:#2b1118">
        <span class='badge badge-err'>UPI NOT CONFIGURED</span> Payment receiver UPI ID is not configured by the administrator right now. Online checkout is temporarily unavailable.
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:12px">
        <h4 style="margin:0">1. Select Package</h4>
        <button type="button" class="secondary" onclick="loadPublicPackages()">Refresh Live Packages</button>
      </div>
      <div id="pubPkgList" class="pkg-grid">Loading live packages...</div>

      <div class="grid">
        <div>
          <label>Customer Name / Device Reference (Optional)</label>
          <input id="pubCustomerRef" maxlength="120" placeholder="Optional customer name, handle, or device reference">
        </div>
        <div>
          <label>Payer Name in UPI App (Optional Reference)</label>
          <input id="pubPayerNameRef" maxlength="120" placeholder="Optional name shown in your UPI app">
        </div>
      </div>

      <h4>2. Choose Payment Method</h4>
      <div class="method-row" id="pubMethodList">
        <button type="button" class="method-btn selected" data-method="QR_OTHER_PHONE" onclick="selectPubMethod('QR_OTHER_PHONE',this)">Method A: QR Payment (Scan / Download QR)</button>
        <button type="button" class="method-btn" data-method="PHONEPE" onclick="selectPubMethod('PHONEPE',this)">Method B: Direct UPI &mdash; PhonePe</button>
        <button type="button" class="method-btn" data-method="GPAY" onclick="selectPubMethod('GPAY',this)">Google Pay</button>
        <button type="button" class="method-btn" data-method="PAYTM" onclick="selectPubMethod('PAYTM',this)">Paytm</button>
        <button type="button" class="method-btn" data-method="BHIM" onclick="selectPubMethod('BHIM',this)">BHIM UPI</button>
        <button type="button" class="method-btn" data-method="UPI_OTHER" onclick="selectPubMethod('UPI_OTHER',this)">Other UPI Apps</button>
      </div>

      <button id="pubCreateOrderBtn" type="button" class="green" onclick="createPublicOrder()">Create Order &amp; Generate Payment Details</button>
      <button id="pubQrToggleBtn" type="button" class="secondary" onclick="toggleAnotherPhoneQr()">Show / Hide QR Code</button>
      <p id="pubOrderMsg" class="msg"></p>

      <div id="pubOrderBox" class="item hidden">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
          <h4 style="margin:0">3. Complete Payment &amp; Upload Screenshot</h4>
          <span id="pubCountdown" class="badge badge-warn">Expires in 05:00</span>
        </div>
        <div id="pubOrderSummary" class="item"></div>

        <div id="pubPayActions" style="margin:10px 0;display:flex;flex-wrap:wrap;gap:8px">
          <a id="pubUpiLaunchLink" class="btn green" href="#">Open Selected UPI App</a>
          <button type="button" class="secondary" onclick="toggleAnotherPhoneQr(true)">Show QR Code</button>
          <button id="pubRefreshStatusBtn" type="button" class="secondary" onclick="refreshPublicOrderStatus()">Refresh Payment Status</button>
        </div>

        <div id="pubQrBox" class="hidden">
          <div class="qr-box">
            <div id="pubQrSvg"></div>
            <div style="font-size:12px;margin-top:6px;font-weight:bold">Scan with PhonePe / GPay / Paytm / BHIM</div>
            <div id="pubQrCaption" style="font-size:11px;color:#30415b;margin-top:3px"></div>
            <div style="margin-top:8px">
              <button type="button" class="secondary" onclick="downloadPubQrPng()">Download QR Image (PNG)</button>
            </div>
          </div>
        </div>

        <div id="pubUploadArea" class="item">
          <h4 style="margin:0 0 6px">Upload Payment Screenshot</h4>
          <p class="muted" style="margin:0 0 8px">Upload your original full-resolution UPI payment screenshot (JPG, JPEG, PNG, or WebP, up to 1.5 MB). Include the exact Unique Payment Remark in your UPI payment note when paying.</p>
          <input id="pubShotFile" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp">
          <div id="pubUploadProgWrap" class="progress-track hidden"><div id="pubUploadProgBar" class="progress-fill"></div></div>
          <button id="pubUploadBtn" type="button" class="green" onclick="uploadPublicScreenshot()">SUBMIT / SEND FOR VERIFICATION</button>
        </div>

        <div id="pubResultBox" class="hidden"></div>
        <div style="margin-top:8px">
          <button type="button" class="secondary" onclick="startNewPublicOrder()">Start New Order</button>
        </div>
      </div>
    </div>
  </section>

  <!-- 3. APPLICATION DOWNLOADS (ULTRA LOADER & VPN APP) -->
  <section id="customerDownloads" class="panel">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
      <div>
        <h2 style="margin:0">Official Application Downloads</h2>
        <p class="muted" style="margin:2px 0 0">Download published files from ULTRA LOADER and VPN APP directly from the official server.</p>
      </div>
      <button type="button" class="secondary" onclick="loadCustomerApps()">Refresh Downloads</button>
    </div>
    <div id="customerAppCards" class="app-dl-grid">Loading published files...</div>
  </section>
</div>

<!-- ==========================================
     MAIN ADMIN PROFESSIONAL DASHBOARD
=========================================== -->
<div id="adminShell" class="admin-shell hidden">
  <header class="topbar">
    <div class="topbar-inner">
      <div class="topbar-left">
        <button type="button" id="backToDashBtn" class="secondary hidden" onclick="openAdminPage('dash_overview')">&larr; Back to Dashboard</button>
        <span class="topbar-brand" onclick="openAdminPage('dash_overview')">ULTRA LOADER</span>
        <div id="adminBreadcrumb" class="breadcrumb">Main Admin Dashboard</div>
      </div>
      <div>
        <button type="button" class="secondary" onclick="refreshCurrentAdminPage()">Refresh</button>
        <button type="button" class="danger" onclick="logout()">Logout</button>
      </div>
    </div>
  </header>

  <main id="adminPageContent" class="admin-body">
    <div class="panel">Loading dashboard...</div>
  </main>
</div>

<!-- ==========================================
     SUBADMIN DASHBOARD (COMPLETE)
=========================================== -->
<section id="subdash" class="public-wrap hidden">
  <div class="panel">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px">
      <div>
        <h2 style="margin:0;color:var(--accent)">Sub Admin Dashboard</h2>
        <div id="subProfileMeta" class="muted">Loading profile...</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <a id="subJoinWaBtn" data-wa-group-link="1" class="btn wa-btn" href="https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2" target="_blank" rel="noopener">Join WhatsApp Group</a>
        <button type="button" class="green" onclick="openSubAddBalanceModal()">+ ADD BALANCE</button>
        <button type="button" class="secondary" onclick="refreshSubDashboard()">Refresh</button>
        <button type="button" class="danger" onclick="logout()">Logout</button>
      </div>
    </div>

    <div id="subProfileCard" class="item" style="margin-bottom:12px">Loading account details...</div>

    <div class="kpi-grid">
      <div class="kpi"><div class="lbl">Wallet Balance</div><div id="subKpiBalance" class="val" style="color:var(--green2)">₹0</div></div>
      <div class="kpi"><div class="lbl">Total Keys</div><div id="subKpiTotalKeys" class="val">0</div></div>
      <div class="kpi"><div class="lbl">Active Keys</div><div id="subKpiActiveKeys" class="val" style="color:var(--green2)">0</div></div>
      <div class="kpi"><div class="lbl">Used Keys</div><div id="subKpiUsedKeys" class="val">0</div></div>
      <div class="kpi"><div class="lbl">Expired Keys</div><div id="subKpiExpiredKeys" class="val" style="color:#ffd073">0</div></div>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:8px">
      <div>
        <p id="wallet" class="msg" style="margin:0;font-weight:700"></p>
        <div id="subPlansBanner" class="muted"></div>
      </div>
      <button type="button" class="green" onclick="openSubAddBalanceModal()">+ ADD BALANCE (UPI / Screenshot)</button>
    </div>
  </div>

  <div class="panel">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
      <h3 style="margin:0">My Balance Requests</h3>
      <button type="button" class="secondary" onclick="loadSubBalanceRequests()">Refresh Requests</button>
    </div>
    <div id="subBalReqSummary" class="muted" style="margin:6px 0"></div>
    <div id="subBalanceRequests" class="vlist"><div class="item muted">No balance requests yet.</div></div>
  </div>

  <div class="panel">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
      <h3 style="margin:0">Sub Admin Forms &amp; Requests</h3>
      <button type="button" class="secondary" onclick="loadSubSubmittedForms()">Refresh Forms</button>
    </div>
    <p class="muted" style="margin:4px 0 8px">Submit verification, pricing, limit, profile, or support forms to Main Admin and track approval status and admin notes.</p>
    <div class="grid">
      <div>
        <label>Form Type</label>
        <select id="subFormType">
          <option value="SUPPORT_REQUEST">Support Request</option>
          <option value="KYC_VERIFICATION">KYC / Identity Verification</option>
          <option value="PROFILE_UPDATE">Profile Update</option>
          <option value="CUSTOM_PRICING">Custom Pricing Request</option>
          <option value="KEY_LIMIT_INCREASE">Key / Device Limit Increase</option>
          <option value="PAYMENT_DISPUTE">Payment / UTR Dispute</option>
          <option value="GENERAL_FORM">General Form</option>
        </select>
      </div>
      <div>
        <label>Subject / Title *</label>
        <input id="subFormSubject" maxlength="160" placeholder="Short summary of your request">
      </div>
    </div>
    <label>Submitted Form Details *</label>
    <textarea id="subFormDetails" rows="3" maxlength="4000" placeholder="Provide complete request details..."></textarea>
    <label>Attach Document or Screenshot (Optional — JPG, PNG, WebP, PDF, TXT, max 1.5 MB)</label>
    <input id="subFormFile" type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,.txt,image/jpeg,image/png,image/webp,application/pdf,text/plain">
    <button id="subFormSubmitBtn" type="button" class="green" onclick="submitSubForm()">Submit Form Request</button>
    <p id="subFormMsg" class="msg"></p>
    <h4 style="margin:12px 0 6px">My Submitted Forms &amp; Approval Status</h4>
    <div id="subFormsSummary" class="muted" style="margin-bottom:6px"></div>
    <div id="subSubmittedFormsList" class="vlist"><div class="item muted">No forms submitted yet.</div></div>
  </div>

  <div class="panel">
    <h3>Generate New Activation Key</h3>
    <label>Validity Mode</label>
    <select id="smode" onchange="toggleSubMode()">
      <option value="plan">Select Plan</option>
      <option value="duration">Custom Duration</option>
      <option value="expiry">Exact expiry</option>
    </select>
    <select id="splanSelect"></select>
    <div id="scustomDurBox" class="hidden">
      <input id="sdays" type="number" min="0" value="30" placeholder="Days">
      <input id="shours" type="number" min="0" max="23" value="0" placeholder="Hours">
      <input id="sminutes" type="number" min="0" max="59" value="0" placeholder="Minutes">
    </div>
    <input id="sexpiry" class="hidden" type="datetime-local">
    <label>Custom Key Suffix (optional; UL- is added automatically)</label>
    <input id="scustomSuffix" maxlength="80" placeholder="e.g. PREMIUM2026">
    <button id="subGenKeyBtn" type="button" class="green" onclick="makeSubKey()">Purchase &amp; Generate Key</button>
    <pre id="snewkey" style="white-space:pre-wrap;word-break:break-all"></pre>
    <p id="smsg" class="msg"></p>
  </div>

  <div class="panel">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
      <h3 style="margin:0">My Generated Keys</h3>
      <button type="button" class="secondary" onclick="loadSubKeys()">Refresh My Keys</button>
    </div>
    <div id="subkeys" class="vlist" style="margin-top:8px"></div>
  </div>

  <div class="panel">
    <h3>My Financial &amp; Key Transactions</h3>
    <div style="margin-bottom:8px">
      <button type="button" class="secondary" onclick="loadMyTx()">Wallet History</button>
      <button type="button" class="secondary" onclick="loadMyKeyTx()">Key Purchase / Upgrade History</button>
    </div>
    <div id="mytx" class="vlist"></div>
  </div>
</section>

<!-- ==========================================
     MODALS (DETAILS / AI SCREENSHOT ZOOM / PERMANENT DELETE)
=========================================== -->
<div id="recordModal" class="modal-backdrop hidden" onclick="if(event.target===this)closeRecordModal()">
  <div class="modal-card">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <h3 id="recordModalTitle" style="margin:0">Record Details</h3>
      <button type="button" class="secondary" onclick="closeRecordModal()">Close</button>
    </div>
    <div id="recordModalBody"></div>
  </div>
</div>

<div id="permDeleteModal" class="modal-backdrop hidden">
  <div class="modal-card" style="max-width:460px">
    <h3 style="color:#ff9aa9">PERMANENT DELETE</h3>
    <p>Are you sure you want to permanently delete the selected records?</p>
    <p class="muted">This action cannot be undone.</p>
    <p id="permDeleteCountNote" class="msg"></p>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
      <button type="button" class="secondary" onclick="closePermDeleteModal()">GO BACK</button>
      <button type="button" class="danger" onclick="executeConfirmedPermDelete()">PERMANENT DELETE</button>
    </div>
  </div>
</div>

<script>
let token = sessionStorage.getItem("ul_token") || "";
let role = sessionStorage.getItem("ul_role") || "";
let cachedPlans = [];
let cachedSubs = [];
let currentAdminPage = "dash_overview";
let adminPageState = { page: 1, pageSize: 12, q: "", status: "", fromDate: "", toDate: "" };
let selectedIds = new Set();
let pendingPermDelete = null;
let shotZoomPct = 100;

const $ = function(id){ return document.getElementById(id); };
const esc = function(s){
  return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
  });
};
function fmtCurr(curr){ return curr === "USD" ? "$" : "₹"; }
function fmtBytes(n){
  const v = Number(n || 0);
  if(v >= 1048576) return (v / 1048576).toFixed(2) + " MB";
  if(v >= 1024) return (v / 1024).toFixed(1) + " KB";
  return v + " B";
}
function showToast(msg){
  const box = $("toastBox");
  if(!box) return;
  box.textContent = msg;
  box.classList.remove("hidden");
  setTimeout(function(){ box.classList.add("hidden"); }, 3200);
}
function badgeFor(st){
  const u = String(st || "").toUpperCase();
  if(["ACTIVE","SCREENSHOT_VERIFIED","VERIFIED","ADMIN_CONFIRMED","SUCCESSFUL","PUBLISHED","APPROVED","ACTIVATION_KEY_GENERATED"].indexOf(u) >= 0) return "<span class='badge badge-ok'>" + esc(st) + "</span>";
  if(["PENDING","REVIEW REQUIRED","PENDING REVIEW","PROVISIONAL","DRAFT","DISABLED","SUBMITTED","PROCESSING","SCREENSHOT_MATCHED","PENDING_PROVIDER_CONFIRMATION","MANUAL_REVIEW"].indexOf(u) >= 0) return "<span class='badge badge-warn'>" + esc(st) + "</span>";
  if(["REVOKED","EXPIRED","REJECTED","CANCELLED","DELETED"].indexOf(u) >= 0) return "<span class='badge badge-err'>" + esc(st) + "</span>";
  return "<span class='badge'>" + esc(st || "-") + "</span>";
}

async function request(path, method, body){
  const r = await fetch("/api" + path, {
    method: method || "GET",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
    body: body ? JSON.stringify(body) : undefined
  });
  let d;
  try{ d = await r.json(); }catch{ throw Error("Invalid server response"); }
  if(!r.ok) throw Error(d.detail ? (d.error + ": " + d.detail) : (d.error || "Request failed"));
  return d;
}

async function copyValue(val, label){
  const msgLabel = label || "Value";
  try{
    await navigator.clipboard.writeText(String(val));
    showToast(msgLabel + " copied to clipboard!");
  }catch{
    const area = document.createElement("textarea");
    area.value = String(val);
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    showToast(ok ? (msgLabel + " copied!") : "Copy failed — please copy manually.");
  }
}

async function copyKey(key){
  return copyValue(key, "Activation key");
}

function showView(){
  const pub = $("publicWrap");
  const adm = $("adminShell");
  const sub = $("subdash");
  const bg = $("ulCyberBg");
  pub.classList.add("hidden");
  adm.classList.add("hidden");
  sub.classList.add("hidden");
  pub.classList.remove("ul-view-enter");
  adm.classList.remove("ul-view-enter");
  sub.classList.remove("ul-view-enter");
  if(role === "admin"){
    document.body.classList.remove("ul-login-mode");
    if(bg) bg.classList.add("hidden");
    cleanupCyberLoginEffects();
    adm.classList.remove("hidden");
    adm.classList.add("ul-view-enter");
  }else if(role === "subadmin"){
    closeRecordModal();
    document.body.classList.remove("ul-login-mode");
    if(bg) bg.classList.add("hidden");
    cleanupCyberLoginEffects();
    sub.classList.remove("hidden");
    sub.classList.add("ul-view-enter");
  }else{
    document.body.classList.add("ul-login-mode");
    if(bg) bg.classList.remove("hidden");
    pub.classList.remove("hidden");
    pub.classList.add("ul-view-enter");
    initCyberLoginEffects();
  }
}

function saveSession(t, r){
  token = t; role = r;
  sessionStorage.setItem("ul_token", t);
  sessionStorage.setItem("ul_role", r);
}

function logout(){
  cleanupCyberLoginEffects();
  sessionStorage.clear();
  location.reload();
}

async function adminLogin(){
  const btn = $("adminLoginBtn");
  const msg = $("loginmsg");
  const inp = $("apass");
  const password = inp ? inp.value : "";
  if(btn && btn.disabled) return;
  if(!password.trim()){
    setAuthMsgState(msg, "error", "Enter admin password");
    setAuthBtnState(btn, "error", "Sign in as Admin");
    if(inp) inp.focus();
    return;
  }
  setAuthBtnState(btn, "loading", "Verifying Admin...");
  setPortalScanningState(true, "VERIFYING ADMIN CREDENTIALS...");
  setAuthMsgState(msg, "loading", "Authenticating with ULTRA LOADER server...");
  try{
    const d = await request("/admin/login", "POST", { password: password });
    if(!d.ok || !d.token) throw Error(d.error || "Login failed");
    saveSession(d.token, "admin");
    setAuthBtnState(btn, "success", "Access Granted");
    setPortalScanningState(false, "ACCESS GRANTED");
    setAuthMsgState(msg, "success", "Authenticated. Loading Admin Dashboard...");
    await new Promise(function(resolve){ setTimeout(resolve, 320); });
    setAuthMsgState(msg, "", "");
    setAuthBtnState(btn, "idle", "Sign in as Admin");
    await start();
  }catch(e){
    setAuthBtnState(btn, "error", "Sign in as Admin");
    setPortalScanningState(false, "AUTH GATEWAY READY");
    setAuthMsgState(msg, "error", e.message || "Admin login failed");
  }
}

async function subLogin(){
  const btn = $("subLoginBtn");
  const msg = $("subloginmsg");
  const userEl = $("suser");
  const passEl = $("spass");
  const username = userEl ? userEl.value.trim() : "";
  const password = passEl ? passEl.value : "";
  if(btn && btn.disabled) return;
  if(!username){
    setAuthMsgState(msg, "error", "Enter subadmin username");
    setAuthBtnState(btn, "error", "Subadmin Sign in");
    if(userEl) userEl.focus();
    return;
  }
  if(!password){
    setAuthMsgState(msg, "error", "Enter subadmin password");
    setAuthBtnState(btn, "error", "Subadmin Sign in");
    if(passEl) passEl.focus();
    return;
  }
  setAuthBtnState(btn, "loading", "Verifying Subadmin...");
  setPortalScanningState(true, "VERIFYING SUBADMIN CREDENTIALS...");
  setAuthMsgState(msg, "loading", "Authenticating Subadmin account...");
  try{
    const d = await request("/subadmin/login", "POST", { username: username, password: password });
    if(!d.ok || !d.token) throw Error(d.error || "Subadmin login failed");
    saveSession(d.token, "subadmin");
    setAuthBtnState(btn, "success", "Access Granted");
    setPortalScanningState(false, "ACCESS GRANTED");
    setAuthMsgState(msg, "success", "Authenticated. Loading Subadmin Panel...");
    await new Promise(function(resolve){ setTimeout(resolve, 320); });
    setAuthMsgState(msg, "", "");
    setAuthBtnState(btn, "idle", "Subadmin Sign in");
    await start();
  }catch(e){
    setAuthBtnState(btn, "error", "Subadmin Sign in");
    setPortalScanningState(false, "AUTH GATEWAY READY");
    setAuthMsgState(msg, "error", e.message || "Subadmin login failed");
  }
}

async function start(){
  showView();
  if(role === "admin"){
    await openAdminPage("dash_overview");
  }else if(role === "subadmin"){
    await refreshSubDashboard();
  }
}

// ==========================================
// CUSTOMER DOWNLOADS + KEY CHECK + PUBLIC BUY
// ==========================================
function renderAppFileListHtml(items, slotLabel){
  if(!items.length){
    return "<div class='muted' style='margin-top:8px'>No published files in " + esc(slotLabel) + " yet.</div>";
  }
  return items.map(function(f){
    const dlUrl = "/api/apps/download?releaseId=" + encodeURIComponent(f.id);
    const canPreview = isPreviewableFile(f.mimeType, f.fileName);
    return "<div class='item' style='margin-top:8px'>"
      + "<div style='display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap'>"
      + "<div><b>" + esc(f.displayName || f.fileName) + "</b> "
      + "<span class='badge badge-info'>" + esc(f.fileType || "FILE") + "</span> "
      + (f.versionNumber ? "<span class='badge'>v" + esc(f.versionNumber) + "</span>" : "") + "</div>"
      + "<div class='muted'>" + fmtBytes(f.fileSize) + " &bull; " + esc((f.releasedAt || f.createdAt || "").slice(0, 10)) + "</div>"
      + "</div>"
      + (f.releaseNotes ? "<p class='muted' style='margin:6px 0'>" + esc(f.releaseNotes) + "</p>" : "")
      + "<div style='margin-top:6px;display:flex;gap:8px;flex-wrap:wrap'>"
      + "<a class='btn green' href='" + dlUrl + "' download='" + esc(f.fileName) + "'>DOWNLOAD</a>"
      + (canPreview ? "<button type='button' class='secondary' onclick=\\"previewAppFileModal('" + esc(f.id) + "','" + esc(f.displayName || f.fileName) + "','" + esc(f.mimeType) + "','" + esc(f.fileName) + "')\\">Preview</button>" : "")
      + "</div></div>";
  }).join("");
}

function isPreviewableFile(mime, fileName){
  const m = String(mime || "").toLowerCase();
  const n = String(fileName || "").toLowerCase();
  return m.indexOf("image/") === 0 || m.indexOf("video/") === 0 || m === "application/pdf" || m.indexOf("text/") === 0 || m === "application/json" || n.endsWith(".txt") || n.endsWith(".pdf") || n.endsWith(".mp4");
}

async function loadCustomerApps(){
  const box = $("customerAppCards");
  if(!box) return;
  try{
    const r = await fetch("/api/apps", { cache: "no-store" });
    const d = await r.json();
    if(!r.ok || !d.ok) throw Error(d.error || "Failed to load downloads");
    const groups = d.apps || {};
    const ultraFiles = Array.isArray(groups.ULTRA_LOADER) ? groups.ULTRA_LOADER : [];
    const vpnFiles = Array.isArray(groups.VPN_APP) ? groups.VPN_APP : [];
    const loaderIcon = "<svg width='26' height='26' viewBox='0 0 24 24' fill='none' stroke='#58d9ff' stroke-width='2'><polygon points='13 2 3 14 12 14 11 22 21 10 12 10 13 2'/></svg>";
    const vpnIcon = "<svg width='26' height='26' viewBox='0 0 24 24' fill='none' stroke='#49d17d' stroke-width='2'><path d='M12 2l7 4v6c0 5-3.5 9.5-7 10-3.5-.5-7-5-7-10V6l7-4z'/><path d='M9 12l2 2 4-4'/></svg>";
    box.innerHTML = ""
      + "<div class='app-card'><div><div class='app-head'><div class='app-icon'>" + loaderIcon + "</div><div><h3 style='margin:0'>ULTRA LOADER</h3><span class='muted'>" + ultraFiles.length + " published file(s)</span></div></div>"
      + renderAppFileListHtml(ultraFiles, "ULTRA LOADER") + "</div></div>"
      + "<div class='app-card'><div><div class='app-head'><div class='app-icon'>" + vpnIcon + "</div><div><h3 style='margin:0'>VPN APP</h3><span class='muted'>" + vpnFiles.length + " published file(s)</span></div></div>"
      + renderAppFileListHtml(vpnFiles, "VPN APP") + "</div></div>";
  }catch(e){
    box.innerHTML = "<div class='msg'>" + esc(e.message || "Could not load downloads") + "</div>";
  }
}

const TRACKING_3LANG_NOTICE_HTML = ""
  + "<div class='item' style='border-left:4px solid var(--accent);background:#0c2036;margin-top:10px'>"
  + "<div style='font-weight:800;color:var(--accent);margin-bottom:6px'>Important — Save Your Payment Tracking ID</div>"
  + "<p style='margin:6px 0;font-size:13px'><b>বাংলা:</b> অনুগ্রহ করে আপনার Transaction Tracking ID লিখে রাখুন। এই ID দিয়ে যেকোনো সময় আপনার পেমেন্টের অবস্থা এবং Activation Key চেক করতে পারবেন। অ্যাপ রিফ্রেশ বা বন্ধ হলেও আপনার পেমেন্টের তথ্য হারাবে না।</p>"
  + "<p style='margin:6px 0;font-size:13px'><b>English:</b> Please note down your Transaction Tracking ID. You can use this ID anytime to check your payment status and Activation Key. Your payment information will remain saved even if you refresh or close the application.</p>"
  + "<p style='margin:6px 0;font-size:13px'><b>हिन्दी:</b> कृपया अपना Transaction Tracking ID नोट कर लें। इस ID की मदद से आप कभी भी अपने पेमेंट का स्टेटस और Activation Key चेक कर सकते हैं। ऐप रिफ्रेश या बंद होने पर भी आपकी पेमेंट जानकारी सुरक्षित रहेगी।</p>"
  + "</div>";

function renderSupportNoticeHtml(trackingId){
  const waUrl = publicPortalCfg.whatsappGroupUrl || "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2";
  const trackInfo = trackingId ? (" (" + esc(trackingId) + ")") : "";
  return "<div class='item' style='border-left:4px solid #25d366;background:#092120;margin-top:10px'>"
    + "<div style='display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px'>"
    + "<b style='color:#62f3bd'>Customer Support &amp; Safety Instructions</b>"
    + "<a data-wa-group-link='1' class='btn wa-btn' href='" + esc(waUrl) + "' target='_blank' rel='noopener'>SUPPORT / JOIN WHATSAPP GROUP</a>"
    + "</div>"
    + "<p style='margin:5px 0;font-size:12.5px'><b>বাংলা:</b> সাহায্যের জন্য WhatsApp গ্রুপে আপনার Payment Tracking ID" + trackInfo + ", পেমেন্ট স্ক্রিনশট এবং সমস্যার বিবরণ (টেক্সট, ভয়েস মেসেজ বা স্ক্রিন রেকর্ডিং) পাঠান। কখনোই আপনার সম্পূর্ণ ব্যাংক অ্যাকাউন্ট নম্বর, UPI PIN, OTP বা পাসওয়ার্ড শেয়ার করবেন না।</p>"
    + "<p style='margin:5px 0;font-size:12.5px'><b>English:</b> For help in the WhatsApp support group, share your Payment Tracking ID" + trackInfo + ", payment screenshot, and short issue description (text, voice message, or screen recording). NEVER share your full bank account number, UPI PIN, OTP, or password.</p>"
    + "<p style='margin:5px 0;font-size:12.5px'><b>हिन्दी:</b> सहायता के लिए WhatsApp ग्रुप में अपनी Payment Tracking ID" + trackInfo + ", पेमेंट स्क्रीनशॉट और समस्या का विवरण (टेक्स्ट, वॉइस मैसेज या स्क्रीन रिकॉर्डिंग) भेजें। कभी भी अपना पूरा बैंक अकाउंट नंबर, UPI PIN, OTP या पासवर्ड साझा न करें।</p>"
    + "</div>";
}

function renderPubUpiStatusUi(){
  const lbl = $("pubUpiIdLabel");
  const nameLbl = $("pubPayeeNameLabel");
  const alertEl = $("pubUpiUnavailableAlert");
  const createBtn = $("pubCreateOrderBtn");
  const qrBtn = $("pubQrToggleBtn");
  const configured = !!publicPortalCfg.upiConfigured && !!publicPortalCfg.upiId;
  if(lbl) lbl.textContent = configured ? publicPortalCfg.upiId : "Not Configured";
  if(nameLbl){
    if(!configured){
      nameLbl.textContent = "";
    }else if(publicPortalCfg.upiVerificationStatus === "VERIFIED" && publicPortalCfg.payeeName){
      nameLbl.textContent = "(Verified Receiver: " + publicPortalCfg.payeeName + ")";
    }else{
      nameLbl.textContent = "(UPI Name Verification Unavailable)";
    }
  }
  if(alertEl) alertEl.classList.toggle("hidden", configured);
  if(createBtn) createBtn.disabled = !configured;
  if(qrBtn) qrBtn.disabled = !configured;
}

async function checkPublicKeyStatus(){
  const inputVal = ($("pubCheckKeyInput")?.value || "").trim();
  const out = $("pubKeyCheckResult");
  if(!out) return;
  if(!inputVal){ out.classList.remove("hidden"); out.innerHTML = "<div class='item'>Enter an Activation Key or Payment Tracking ID first.</div>"; return; }
  out.classList.remove("hidden");
  out.innerHTML = "<div class='item'>Checking status...</div>";
  try{
    const headers = {};
    if(token && role === "admin") headers["Authorization"] = "Bearer " + token;
    const r = await fetch("/api/status/check?id=" + encodeURIComponent(inputVal) + "&deviceId=" + encodeURIComponent(getPubDeviceId()), {
      cache: "no-store",
      headers: headers
    });
    const d = await r.json();
    if(r.status === 404){
      out.innerHTML = "<div class='item'><span class='badge badge-err'>Record Not Found</span> No matching Activation Key or Payment Tracking ID was found.</div>";
      return;
    }
    if(r.status === 403){
      out.innerHTML = "<div class='item'><span class='badge badge-err'>ACCESS DENIED</span> " + esc(d.error || "Access denied for this Payment Tracking ID.") + "</div>";
      return;
    }
    if(!r.ok || !d.ok) throw Error(d.error || "Record Not Found");

    if(d.lookupType === "PAYMENT_TRACKING"){
      const st = d.trackingStatus || d.verificationStatus || d.paymentStatus || "SUBMITTED";
      const custLbl = d.trackingStatusCustomerLabel || st;
      const keyBlock = d.activationKey
        ? "<div class='key-box' style='margin-top:10px'>"
          + "<div style='font-weight:800;color:#62f3bd'>SUCCESSFUL &mdash; ACTIVATION KEY ISSUED</div>"
          + "<div style='font-family:monospace;font-size:19px;font-weight:800;background:#07151a;padding:10px;border-radius:8px;border:1px solid #21d49a;margin:8px 0;word-break:break-all'>" + esc(d.activationKey) + "</div>"
          + "<button type='button' class='green' onclick=\\"copyValue('" + esc(d.activationKey) + "','Activation key')\\">COPY ACTIVATION KEY</button>"
          + (d.keyStatus ? "<div class='muted' style='margin-top:6px'>Key Status: " + badgeFor(d.keyStatus) + (d.keyExpiresAt ? " | Expires: " + esc(fmtUtcShort(d.keyExpiresAt)) : "") + (d.remainingValidity ? " | Remaining: <b>" + esc(d.remainingValidity) + "</b>" : "") + "</div>" : "")
          + "</div>"
        : "";
      const needsHelp = !d.activationKey && ["REJECTED","EXPIRED","MANUAL_REVIEW","PENDING_PROVIDER_CONFIRMATION","SCREENSHOT_MATCHED","PROCESSING","SUBMITTED"].indexOf(st) >= 0;
      out.innerHTML = "<div class='item'>"
        + "<div style='display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px'>"
        + "<div><b>Payment Tracking ID:</b> <code style='font-size:15px;color:var(--accent)'>" + esc(d.paymentTrackingId) + "</code> "
        + "<button type='button' class='secondary' style='padding:4px 8px;font-size:11px' onclick=\\"copyValue('" + esc(d.paymentTrackingId) + "','Payment Tracking ID')\\">COPY ID</button></div>"
        + "<div>" + badgeFor(st) + " <span class='badge'>" + esc(custLbl) + "</span></div>"
        + "</div>"
        + "<div class='muted' style='margin-top:6px'><b>Order ID:</b> " + esc(d.orderId || "-") + " | <b>Package:</b> " + esc(d.packageName || "-") + " | <b>Amount:</b> " + fmtCurr(d.currency) + esc(d.amount || 0) + "</div>"
        + "<div class='muted' style='margin-top:4px'><b>Unique Remark:</b> " + esc(d.uniqueRemark || "-") + " | <b>Submitted:</b> " + esc(fmtUtcShort(d.submissionTimestamp || d.createdAt)) + "</div>"
        + "<div class='muted' style='margin-top:4px'><b>Verification Result:</b> " + esc(d.verificationResult || "-") + (d.transactionId ? " | <b>Bank Txn ID / UTR:</b> " + esc(d.transactionId) : "") + "</div>"
        + (d.trackingStatusMessage ? "<p class='msg' style='margin:6px 0'>" + esc(d.trackingStatusMessage) + "</p>" : "")
        + (d.manualReviewNote ? "<div class='item' style='padding:8px;margin-top:6px;border-left:3px solid var(--warn)'><b>Admin Review Note:</b> " + esc(d.manualReviewNote) + "</div>" : "")
        + keyBlock
        + (needsHelp ? renderSupportNoticeHtml(d.paymentTrackingId) : "")
        + "</div>";
      return;
    }

    out.innerHTML = "<div class='item'>"
      + "<div style='display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px'>"
      + "<div><b>Activation Key:</b> <code>" + esc(d.keyHint || inputVal) + "</code></div>"
      + "<div>" + badgeFor(d.status) + "</div>"
      + "</div>"
      + "<div class='muted' style='margin-top:6px'><b>Package:</b> " + esc(d.planName || (d.durationDays + "d")) + " | <b>Activation / Issued Date:</b> " + esc(fmtUtcShort(d.activationDate || d.createdAt)) + "</div>"
      + "<div class='muted' style='margin-top:4px'><b>Expiry Date:</b> " + esc(fmtUtcShort(d.expiresAt)) + " | <b>Remaining Validity:</b> <b>" + esc(d.remainingValidity || "-") + "</b></div>"
      + "<div class='muted' style='margin-top:4px'><b>Activation Status:</b> " + esc(d.existingActivationStatus || "-") + " (" + esc(d.devicesUsed || 0) + "/" + esc(d.maxDevices || 1) + " devices)</div>"
      + "</div>";
  }catch(e){
    out.innerHTML = "<div class='item'><span class='badge badge-err'>Record Not Found</span> " + esc(e.message) + "</div>";
  }
}

let pubPackages = [];
let pubSelectedPkgId = "";
let pubSelectedMethod = "QR_OTHER_PHONE";
let pubCurrentOrder = null;
let pubCountdownTimer = null;
let pubPollTimer = null;
let pubClockOffsetMs = 0;

function getPubDeviceId(){
  let id = "";
  try{ id = localStorage.getItem("ul_pub_device_id") || ""; }catch{}
  if(!id){
    const raw = (window.crypto && crypto.randomUUID) ? crypto.randomUUID().replace(/-/g,"").slice(0,16).toUpperCase() : Math.random().toString(36).slice(2,18).toUpperCase();
    id = "WEB-" + raw;
    try{ localStorage.setItem("ul_pub_device_id", id); }catch{}
  }
  return id;
}

function saveActivePubOrder(orderId){
  try{ if(orderId) localStorage.setItem("ul_active_pub_order", orderId); else localStorage.removeItem("ul_active_pub_order"); }catch{}
}

function stopPubTimers(){
  if(pubCountdownTimer){ clearInterval(pubCountdownTimer); pubCountdownTimer = null; }
  if(pubPollTimer){ clearInterval(pubPollTimer); pubPollTimer = null; }
}

function openPublicBuy(){
  $("publicBuy").classList.remove("hidden");
  ensurePublicConfig().then(renderPubUpiStatusUi);
  loadPublicPackages();
  $("publicBuy").scrollIntoView({ behavior: "smooth", block: "start" });
}

function closePublicBuy(){
  stopPubTimers();
  $("publicBuy").classList.add("hidden");
}

function pubMethodLabel(code){
  return ({PHONEPE:"PhonePe",GPAY:"Google Pay",PAYTM:"Paytm",BHIM:"BHIM UPI",UPI_OTHER:"Other UPI App",QR_OTHER_PHONE:"QR Payment"})[code] || "UPI App";
}

function renderPubPackages(){
  const list = $("pubPkgList");
  if(!list) return;
  if(!pubPackages.length){ list.innerHTML = "<div class='muted'>No active packages available right now.</div>"; return; }
  if(!pubSelectedPkgId || !pubPackages.some(function(p){ return p.id === pubSelectedPkgId; })){
    pubSelectedPkgId = pubPackages[0].id;
  }
  list.innerHTML = pubPackages.map(function(p){
    const sel = p.id === pubSelectedPkgId ? " selected" : "";
    return "<div class='pkg-card" + sel + "' onclick=\\"selectPubPackage('" + esc(p.id) + "')\\">"
      + "<div style='font-size:16px;font-weight:bold;color:#58d9ff'>" + esc(p.name) + "</div>"
      + "<div style='font-size:19px;font-weight:bold;margin:5px 0;color:#62f3bd'>" + fmtCurr(p.currency) + esc(p.price) + " <span class='muted'>" + esc(p.currency || "INR") + "</span></div>"
      + "<div class='muted'>Validity: <b>" + esc(p.durationDays) + " Day(s)</b></div>"
      + (p.description ? "<div class='muted' style='margin-top:4px;font-size:12px'>" + esc(p.description) + "</div>" : "")
      + "</div>";
  }).join("");
}

function selectPubPackage(id){ pubSelectedPkgId = id; renderPubPackages(); }

async function loadPublicPackages(){
  const list = $("pubPkgList");
  if(list) list.innerHTML = "Loading live packages...";
  try{
    const r = await fetch("/api/packages", { cache: "no-store" });
    const d = await r.json();
    if(!r.ok || !d.ok) throw Error(d.error || "Could not load packages");
    publicPortalCfg.upiConfigured = !!d.upiConfigured;
    publicPortalCfg.upiId = d.upiId || "";
    publicPortalCfg.payeeName = d.payeeName || "";
    publicPortalCfg.upiVerificationStatus = d.upiVerificationStatus || (d.upiConfigured ? "UNVERIFIED" : "UNCONFIGURED");
    renderPubUpiStatusUi();
    pubPackages = (d.packages || []).filter(function(p){ return p.active !== false; });
    renderPubPackages();
  }catch(e){
    if(list) list.innerHTML = "<div class='msg'>" + esc(e.message) + "</div>";
  }
}

function selectPubMethod(method, btn){
  pubSelectedMethod = method;
  document.querySelectorAll("#pubMethodList .method-btn").forEach(function(b){
    b.classList.toggle("selected", b === btn || b.getAttribute("data-method") === method);
  });
  if(pubCurrentOrder && method === "QR_OTHER_PHONE") toggleAnotherPhoneQr(true);
}

function showPubOrderUI(d){
  pubCurrentOrder = d;
  saveActivePubOrder(d.orderId);
  $("pubOrderBox").classList.remove("hidden");
  const recvName = d.recipientName ? esc(d.recipientName) : "UPI NAME VERIFICATION UNAVAILABLE";
  const remark = d.uniqueRemark || "";
  const remarkHtml = remark
    ? "<div style='margin:6px 0;padding:8px;border-radius:8px;background:#081729;border:1px dashed var(--accent)'>"
      + "<b>Unique Payment Remark (Add in UPI Note):</b> <code style='color:var(--accent);font-size:14px'>" + esc(remark) + "</code> "
      + "<button type='button' class='secondary' style='padding:4px 8px;font-size:11px' onclick=\\"copyValue('" + esc(remark) + "','Unique Payment Remark')\\">COPY REMARK</button>"
      + "</div>"
    : "";
  const trackLine = d.paymentTrackingId
    ? "<br><b>Payment Tracking ID:</b> <code style='color:var(--accent)'>" + esc(d.paymentTrackingId) + "</code> "
      + "<button type='button' class='secondary' style='padding:3px 7px;font-size:11px' onclick=\\"copyValue('" + esc(d.paymentTrackingId) + "','Payment Tracking ID')\\">COPY ID</button>"
    : "";
  $("pubOrderSummary").innerHTML = ""
    + "<b>Order ID:</b> " + esc(d.orderId) + " | <b>Method:</b> " + esc(pubMethodLabel(d.paymentMethod)) + "<br>"
    + "<b>Package:</b> " + esc(d.packageName) + " (" + esc(d.durationDays) + "d) | <b>Exact Amount:</b> " + fmtCurr(d.currency) + esc(d.amount) + " " + esc(d.currency) + "<br>"
    + "<b>Receiver UPI ID:</b> <b>" + esc(d.recipientUpi) + "</b> | <b>Receiver Name:</b> " + recvName
    + trackLine
    + (d.customerRef ? "<br><b>Customer Ref:</b> " + esc(d.customerRef) : "")
    + (d.payerNameReference ? "<br><b>Payer Reference:</b> " + esc(d.payerNameReference) : "")
    + remarkHtml;
  const upiLink = $("pubUpiLaunchLink");
  if(upiLink){
    upiLink.href = d.upiUri || "#";
    upiLink.textContent = "Open " + pubMethodLabel(d.paymentMethod) + " (" + fmtCurr(d.currency) + d.amount + ")";
  }
  if($("pubQrSvg") && (d.qrPayload || d.upiUri)){
    $("pubQrSvg").innerHTML = renderUpiQrSvg(d.qrPayload || d.upiUri);
  }
  if($("pubQrCaption")){
    $("pubQrCaption").textContent = d.recipientUpi + (d.recipientName ? " (" + d.recipientName + ")" : "") + " • " + fmtCurr(d.currency) + d.amount + (remark ? " • Remark: " + remark : "") + " • " + d.orderId;
  }
  $("pubQrBox").classList.toggle("hidden", pubSelectedMethod !== "QR_OTHER_PHONE");
  startPubCountdown(d.expiresAt);
  if(d.activationKey || d.paymentTrackingId || (d.verificationResult && d.verificationResult !== "NONE")){
    renderPublicOrderResult(d, !!d.activationKey || d.verificationStatus === "PENDING_PROVIDER_CONFIRMATION");
  }
}

function downloadPubQrPng(){
  if(!pubCurrentOrder || !(pubCurrentOrder.qrPayload || pubCurrentOrder.upiUri)) return;
  const payload = pubCurrentOrder.qrPayload || pubCurrentOrder.upiUri;
  const mat = encodeQrCodeMatrix(payload);
  const n = mat.length;
  const cell = 8;
  const pad = 28;
  const qrPx = n * cell;
  const w = qrPx + pad * 2;
  const footerH = 110;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = qrPx + pad * 2 + footerH;
  const ctx = canvas.getContext("2d");
  if(!ctx) return;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000000";
  for(let r = 0; r < n; r++){
    for(let c = 0; c < n; c++){
      if(mat[r][c]) ctx.fillRect(pad + c * cell, pad + r * cell, cell, cell);
    }
  }
  ctx.fillStyle = "#0b1a2d";
  ctx.font = "bold 14px system-ui,sans-serif";
  ctx.textAlign = "center";
  const cx = canvas.width / 2;
  let y = qrPx + pad * 2 + 12;
  ctx.fillText("UPI ID: " + (pubCurrentOrder.recipientUpi || ""), cx, y);
  y += 20;
  ctx.font = "12px system-ui,sans-serif";
  ctx.fillText("Receiver: " + (pubCurrentOrder.recipientName || "UPI NAME VERIFICATION UNAVAILABLE"), cx, y);
  y += 20;
  ctx.font = "bold 14px system-ui,sans-serif";
  ctx.fillText("Amount: " + fmtCurr(pubCurrentOrder.currency) + pubCurrentOrder.amount + " " + (pubCurrentOrder.currency || "INR"), cx, y);
  y += 20;
  ctx.font = "bold 12px monospace";
  ctx.fillText("Remark: " + (pubCurrentOrder.uniqueRemark || pubCurrentOrder.orderId), cx, y);
  const link = document.createElement("a");
  link.download = "ultra-loader-qr-" + (pubCurrentOrder.orderId || "order") + ".png";
  link.href = canvas.toDataURL("image/png");
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast("Payment QR image downloaded!");
}

async function createPublicOrder(){
  const msg = $("pubOrderMsg");
  const btn = $("pubCreateOrderBtn");
  if(!publicPortalCfg.upiConfigured){
    if(msg) msg.textContent = "Receiver UPI ID is not configured right now.";
    return;
  }
  if(!pubSelectedPkgId){ if(msg) msg.textContent = "Please select a package first."; return; }
  if(btn) btn.disabled = true;
  if(msg) msg.textContent = "Creating payment order...";
  stopPubTimers();
  try{
    const r = await fetch("/api/payments/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        packageId: pubSelectedPkgId,
        deviceId: getPubDeviceId(),
        customerRef: ($("pubCustomerRef")?.value || "").trim(),
        payerNameReference: ($("pubPayerNameRef")?.value || "").trim(),
        paymentMethod: pubSelectedMethod,
        requestId: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ("req-" + Date.now() + "-" + Math.random())
      })
    });
    const d = await r.json();
    if(!r.ok || !d.ok) throw Error(d.error || "Order creation failed");
    pubClockOffsetMs = Date.parse(d.createdAt) ? (Date.parse(d.createdAt) - Date.now()) : 0;
    if(msg) msg.textContent = "";
    $("pubResultBox").classList.add("hidden");
    $("pubResultBox").innerHTML = "";
    $("pubUploadArea").classList.remove("hidden");
    if($("pubShotFile")) $("pubShotFile").value = "";
    if($("pubUploadBtn")) $("pubUploadBtn").disabled = false;
    showPubOrderUI(d);
  }catch(e){
    if(msg) msg.textContent = e.message || "Could not create order";
  }finally{
    if(btn && publicPortalCfg.upiConfigured) btn.disabled = false;
  }
}

function toggleAnotherPhoneQr(forceShow){
  if(!pubCurrentOrder){
    selectPubMethod("QR_OTHER_PHONE", document.querySelector('#pubMethodList .method-btn[data-method="QR_OTHER_PHONE"]'));
    createPublicOrder();
    return;
  }
  const box = $("pubQrBox");
  if(!box) return;
  if(forceShow === true) box.classList.remove("hidden"); else box.classList.toggle("hidden");
}

function startPubCountdown(expiresAtIso){
  if(pubCountdownTimer){ clearInterval(pubCountdownTimer); pubCountdownTimer = null; }
  const badge = $("pubCountdown");
  if(!badge) return;
  const endMs = Date.parse(expiresAtIso || "");
  function tick(){
    if(pubCurrentOrder && pubCurrentOrder.activationKey){
      badge.className = "badge badge-ok";
      badge.textContent = "Confirmed — Key Issued";
      clearInterval(pubCountdownTimer); pubCountdownTimer = null; return;
    }
    const leftMs = Number.isFinite(endMs) ? Math.max(0, endMs - (Date.now() + pubClockOffsetMs)) : 300000;
    const secTotal = Math.ceil(leftMs / 1000);
    badge.textContent = "Expires in " + String(Math.floor(secTotal / 60)).padStart(2, "0") + ":" + String(secTotal % 60).padStart(2, "0");
    if(leftMs <= 0){
      badge.className = "badge badge-err";
      badge.textContent = "Expired (00:00)";
      if($("pubUploadBtn")) $("pubUploadBtn").disabled = true;
      clearInterval(pubCountdownTimer); pubCountdownTimer = null;
    }else{
      badge.className = "badge badge-warn";
    }
  }
  tick();
  pubCountdownTimer = setInterval(tick, 1000);
}

function uploadPublicScreenshot(){
  const resultBox = $("pubResultBox");
  if(!pubCurrentOrder || !pubCurrentOrder.orderId){
    if(resultBox){ resultBox.classList.remove("hidden"); resultBox.innerHTML = "<div class='item'><span class='badge badge-warn'>ORDER REQUIRED</span><p class='msg'>Please create an order first.</p></div>"; }
    return;
  }
  const input = $("pubShotFile");
  const file = input && input.files && input.files[0];
  if(!file){
    if(resultBox){ resultBox.classList.remove("hidden"); resultBox.innerHTML = "<div class='item'><span class='badge badge-warn'>FILE REQUIRED</span><p class='msg'>Please choose a payment screenshot file (JPG, JPEG, PNG, or WebP).</p></div>"; }
    return;
  }
  const name = String(file.name || "").toLowerCase();
  if(!new RegExp("\\\\.(jpe?g|png|webp)$").test(name) && file.type && !new RegExp("^image/(jpeg|png|webp)$").test(file.type)){
    if(resultBox){ resultBox.classList.remove("hidden"); resultBox.innerHTML = "<div class='item'><span class='badge badge-err'>INVALID FILE</span><p class='msg'>Only JPG, JPEG, PNG, or WebP screenshot files are accepted.</p></div>"; }
    return;
  }
  if(file.size > 1536 * 1024){
    if(resultBox){ resultBox.classList.remove("hidden"); resultBox.innerHTML = "<div class='item'><span class='badge badge-err'>FILE TOO LARGE</span><p class='msg'>Screenshot exceeds 1.5 MB limit (" + fmtBytes(file.size) + "). Please upload a screenshot under 1.5 MB.</p></div>"; }
    return;
  }
  const btn = $("pubUploadBtn");
  const progWrap = $("pubUploadProgWrap");
  const progBar = $("pubUploadProgBar");
  if(btn) btn.disabled = true;
  if(progWrap){ progWrap.classList.remove("hidden"); progBar.style.width = "10%"; }
  resultBox.classList.remove("hidden");
  resultBox.innerHTML = "<div class='item'>Uploading payment screenshot and generating your Payment Tracking ID...</div>";

  const form = new FormData();
  form.append("orderId", pubCurrentOrder.orderId);
  form.append("deviceId", getPubDeviceId());
  form.append("screenshot", file, file.name || "screenshot.png");

  const xhr = new XMLHttpRequest();
  xhr.open("POST", "/api/payments/upload");
  xhr.upload.onprogress = function(ev){
    if(ev.lengthComputable && progBar){
      progBar.style.width = Math.min(95, Math.round((ev.loaded / ev.total) * 100)) + "%";
    }
  };
  xhr.onload = function(){
    if(progBar) progBar.style.width = "100%";
    let d;
    try{ d = JSON.parse(xhr.responseText || "{}"); }catch{ d = { error: "Invalid server response" }; }
    if(d && d.orderId) pubCurrentOrder = Object.assign({}, pubCurrentOrder, d);
    renderPublicOrderResult(d, xhr.status >= 200 && xhr.status < 300);
    if(btn && (xhr.status === 400 || xhr.status >= 500)){
      btn.disabled = false;
    }
    if(d && !d.activationKey && ["Rejected","Cancelled","Expired"].indexOf(d.paymentStatus) < 0){
      startPubStatusPoll();
    }
  };
  xhr.onerror = function(){
    resultBox.innerHTML = "<div class='item'><span class='badge badge-err'>UPLOAD ERROR</span><p class='msg'>Network error while uploading screenshot.</p></div>";
    if(btn) btn.disabled = false;
  };
  xhr.send(form);
}

function startPubStatusPoll(){
  if(pubPollTimer){ clearInterval(pubPollTimer); pubPollTimer = null; }
  pubPollTimer = setInterval(refreshPublicOrderStatus, 6000);
}

async function refreshPublicOrderStatus(){
  if(!pubCurrentOrder || !pubCurrentOrder.orderId) return;
  try{
    const r = await fetch("/api/payments/status?orderId=" + encodeURIComponent(pubCurrentOrder.orderId) + "&deviceId=" + encodeURIComponent(getPubDeviceId()), { cache: "no-store" });
    const d = await r.json();
    if(!r.ok || !d.ok) return;
    pubCurrentOrder = Object.assign({}, pubCurrentOrder, d);
    if(d.activationKey || d.paymentTrackingId || d.paymentStatus !== "Pending" || (d.verificationResult && d.verificationResult !== "NONE")){
      renderPublicOrderResult(d, !!d.activationKey || d.verificationStatus === "PENDING_PROVIDER_CONFIRMATION");
    }
    if(d.activationKey || ["Rejected","Cancelled","Expired"].indexOf(d.paymentStatus) >= 0){
      clearInterval(pubPollTimer); pubPollTimer = null;
    }
  }catch{}
}

function renderPublicOrderResult(d, isOk){
  const box = $("pubResultBox");
  const uploadArea = $("pubUploadArea");
  if(!box) return;
  box.classList.remove("hidden");

  const trackId = (d && d.paymentTrackingId) || (pubCurrentOrder && pubCurrentOrder.paymentTrackingId) || "";
  const bankTxn = (d && (d.transactionId || d.upiTxnRef)) || (pubCurrentOrder && (pubCurrentOrder.transactionId || pubCurrentOrder.upiTxnRef)) || "";
  const remark = (d && d.uniqueRemark) || (pubCurrentOrder && pubCurrentOrder.uniqueRemark) || "";
  const amount = (d && d.amount !== undefined) ? d.amount : (pubCurrentOrder ? pubCurrentOrder.amount : "");
  const currency = (d && d.currency) || (pubCurrentOrder ? pubCurrentOrder.currency : "INR");
  const orderId = (d && d.orderId) || (pubCurrentOrder ? pubCurrentOrder.orderId : "");
  const trackCardHtml = trackId
    ? "<div class='item' style='border-left:4px solid var(--accent);background:#0c2238;margin-bottom:10px'>"
      + "<div style='display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px'>"
      + "<div><span class='muted'>Payment Tracking ID</span><br><code style='font-size:18px;font-weight:800;color:var(--accent)'>" + esc(trackId) + "</code></div>"
      + "<button type='button' class='secondary' onclick=\\"copyValue('" + esc(trackId) + "','Payment Tracking ID')\\">COPY ID</button>"
      + "</div>"
      + "<div class='muted' style='margin-top:6px'><b>Order ID:</b> " + esc(orderId || "-") + " | <b>Amount:</b> " + fmtCurr(currency) + esc(amount) + (remark ? " | <b>Unique Remark:</b> " + esc(remark) : "") + "</div>"
      + "<div class='muted' style='margin-top:4px'><b>Bank Transaction ID / UTR:</b> " + esc(bankTxn || "Not yet visible / pending extraction") + "</div>"
      + "</div>"
    : "";

  if(d && d.activationKey){
    if(uploadArea) uploadArea.classList.add("hidden");
    startPubCountdown(d.expiresAt);
    const kEsc = esc(d.activationKey);
    const payLabel = d.bankVerified ? "SUCCESSFUL (Payment Confirmed)" : "SUCCESSFUL (Admin Confirmed)";
    const note = d.bankVerified
      ? "Payment settled via verified provider confirmation."
      : "Approved by Main Admin after payment verification.";
    box.innerHTML = ""
      + trackCardHtml
      + "<div class='key-box'>"
      + "<div style='font-size:15px;font-weight:800;color:#62f3bd;letter-spacing:.4px'>SUCCESSFUL &mdash; PAYMENT CONFIRMED</div>"
      + "<div style='margin-top:4px'><b>Payment Status:</b> <span class='badge badge-ok'>" + esc(payLabel) + "</span></div>"
      + "<div style='font-size:12px;color:#bde9d7;margin-top:8px;font-weight:700'>YOUR ACTIVATION KEY</div>"
      + "<div style='font-family:monospace;font-size:20px;font-weight:800;background:#07151a;padding:10px 12px;border-radius:8px;border:1px solid #21d49a;margin:8px 0;word-break:break-all'>" + kEsc + "</div>"
      + "<button type='button' class='green' onclick=\\"copyValue('" + kEsc + "','Activation key')\\">COPY ACTIVATION KEY</button>"
      + "<div style='margin-top:8px'><b>Package:</b> " + esc(d.packageName) + " (" + esc(d.durationDays) + "d) | <b>Key Status:</b> " + badgeFor(d.keyStatus || "ACTIVE") + "</div>"
      + "<div class='muted' style='margin-top:6px'>" + esc(note) + "</div>"
      + "</div>";
    return;
  }

  const vr = (d && (d.trackingStatus || d.verificationResult)) || (isOk ? "PENDING_PROVIDER_CONFIRMATION" : "REJECTED");
  const ps = (d && d.paymentStatus) || "Pending";
  const reasons = (d && d.verificationReasons && d.verificationReasons.length)
    ? d.verificationReasons
    : [(d && (d.trackingStatusMessage || d.error)) || "Submission recorded."];
  const badgeCls = (vr === "REJECTED" || ps === "Rejected") ? "badge-err" : "badge-warn";
  box.innerHTML = ""
    + trackCardHtml
    + "<div class='item'>"
    + "<div><span class='badge " + badgeCls + "'>" + esc(vr) + " (" + esc(ps) + ")</span>"
    + (d && d.duplicateScreenshotWarning ? " <span class='badge badge-err'>REPEATED SCREENSHOT FLAGGED</span>" : "") + "</div>"
    + "<p class='msg' style='margin:8px 0'>" + esc(reasons.join("\\n")) + "</p>"
    + (d && d.manualReviewNote ? "<div class='muted' style='margin:6px 0'><b>Reviewer Note:</b> " + esc(d.manualReviewNote) + "</div>" : "")
    + "<div class='muted'>No activation key is issued until verified payment settlement or Main Admin confirmation.</div>"
    + "<div style='margin-top:8px;display:flex;flex-wrap:wrap;gap:8px'>"
    + "<button type='button' class='secondary' onclick='refreshPublicOrderStatus()'>Refresh Status</button>"
    + "</div>"
    + "</div>"
    + (trackId ? TRACKING_3LANG_NOTICE_HTML : "")
    + renderSupportNoticeHtml(trackId);
}

function startNewPublicOrder(){
  stopPubTimers();
  pubCurrentOrder = null;
  saveActivePubOrder("");
  $("pubOrderBox").classList.add("hidden");
  $("pubResultBox").classList.add("hidden");
  $("pubResultBox").innerHTML = "";
  $("pubUploadArea").classList.remove("hidden");
  if($("pubShotFile")) $("pubShotFile").value = "";
  if($("pubUploadBtn")) $("pubUploadBtn").disabled = false;
  if($("pubOrderMsg")) $("pubOrderMsg").textContent = "";
}

async function restoreActivePubOrder(){
  let savedId = "";
  try{ savedId = localStorage.getItem("ul_active_pub_order") || ""; }catch{}
  if(!savedId) return;
  try{
    const r = await fetch("/api/payments/status?orderId=" + encodeURIComponent(savedId) + "&deviceId=" + encodeURIComponent(getPubDeviceId()), { cache: "no-store" });
    const d = await r.json();
    if(r.ok && d.ok && d.orderId && d.paymentStatus !== "Cancelled"){
      $("publicBuy").classList.remove("hidden");
      loadPublicPackages();
      showPubOrderUI(d);
      if(!d.activationKey && ["Rejected","Cancelled","Expired"].indexOf(d.paymentStatus) < 0) startPubStatusPoll();
    }else if(r.status === 404){
      saveActivePubOrder("");
    }
  }catch{}
}

// ==========================================
// MAIN ADMIN NAVIGATION & MODULE TABS
// ==========================================
const PAGE_META = {
  dash_overview: ["Dashboard", "Overview"],
  dash_activity: ["Activity & Archives", "Recent Activity"],
  key_generate: ["Activation Key Management", "Generate Activation Key"],
  key_list: ["Activation Key Management", "View Activation Keys"],
  key_requests: ["Activation Key Management", "Key Requests"],
  key_active: ["Activation Key Management", "Active Keys"],
  key_expired: ["Activation Key Management", "Expired Keys"],
  key_revoked: ["Activation Key Management", "Revoked Keys"],
  key_history: ["Activation Key Management", "Activation Key History"],
  pkg_create: ["Package Management", "Create New Package"],
  pkg_list: ["Package Management", "View Packages"],
  pkg_edit: ["Package Management", "Edit Packages"],
  pkg_history: ["Package Management", "Package History"],
  pay_requests: ["Payment Management", "Payment Requests"],
  pay_tx: ["Payment Management", "View Transactions"],
  pay_ai: ["Payment Management", "Payment Verification"],
  pay_history: ["Payment Management", "Payment History"],
  pay_rejected: ["Payment Management", "Rejected Payments"],
  pay_settings: ["Payment Management", "Payment Settings (UPI ID)"],
  app_ultraloader: ["Application Management", "ULTRA LOADER"],
  app_vpnapp: ["Application Management", "VPN APP"],
  app_upload: ["Application Management", "Add / Upload Files (+)"],
  app_published: ["Application Management", "Published Files"],
  app_history: ["Application Management", "File History"],
  app_downloads: ["Application Management", "Download Management"],
  usr_customers: ["Customer & Device Management", "All Customers"],
  usr_devices: ["Customer & Device Management", "Device Management"],
  usr_subadmins: ["Sub Admin Management", "Sub Admin Management"],
  usr_subadmin_forms: ["Sub Admin Management", "Sub Admin Forms"],
  sys_flash: ["Flash Message Management", "Flash Pop-up Notice Manager"],
  sys_updates: ["App Update Management", "In-App OTA Update Configuration"],
  sys_logs: ["Activity Logs & Deleted Records", "Admin Activity Logs"],
  sys_deleted: ["Activity Logs & Deleted Records", "Deleted Records"],
  sys_settings: ["System Settings", "System Settings & App Config"]
};

const MODULE_TABS = {
  keys: [
    ["key_list", "View All Keys"],
    ["key_generate", "+ Generate Key"],
    ["key_requests", "Key Requests"],
    ["key_active", "Active Keys"],
    ["key_expired", "Expired Keys"],
    ["key_revoked", "Revoked Keys"],
    ["key_history", "Key History"]
  ],
  packages: [
    ["pkg_list", "View Packages"],
    ["pkg_create", "+ Create Package"],
    ["pkg_edit", "Edit Packages"],
    ["pkg_history", "Package History"]
  ],
  payments: [
    ["pay_settings", "Payment Settings (UPI ID)"],
    ["pay_requests", "Payment Requests"],
    ["pay_ai", "Payment Verification"],
    ["pay_tx", "Transactions"],
    ["pay_history", "Payment History"],
    ["pay_rejected", "Rejected Payments"]
  ],
  subadmins: [
    ["usr_subadmins", "Sub Admin Management"],
    ["usr_subadmin_forms", "Sub Admin Forms"]
  ],
  apps: [
    ["app_ultraloader", "ULTRA LOADER"],
    ["app_vpnapp", "VPN APP"],
    ["app_upload", "+ Add / Upload Files"],
    ["app_published", "Published Files"],
    ["app_history", "File History"],
    ["app_downloads", "Download Management"]
  ],
  customers: [
    ["usr_customers", "All Customers"],
    ["usr_devices", "Device Management"]
  ],
  logs: [
    ["sys_logs", "Activity Logs"],
    ["sys_deleted", "Deleted Records (Trash)"]
  ],
  config: [
    ["sys_flash", "Flash Message Management"],
    ["sys_updates", "App Update Management"],
    ["sys_settings", "System Settings & Pricing"]
  ]
};

function renderModuleHeader(moduleTitle, groupKey, subtitle){
  const tabs = MODULE_TABS[groupKey] || [];
  const tabsHtml = tabs.length
    ? "<div class='subtab-bar'>" + tabs.map(function(t){
        return "<button type='button' class='subtab-btn" + (currentAdminPage === t[0] ? " active" : "") + "' onclick=\\"openAdminPage('" + t[0] + "')\\">" + esc(t[1]) + "</button>";
      }).join("") + "</div>"
    : "";
  return "<div class='page-head'>"
    + "<div><h2 style='margin:0'>" + esc(moduleTitle) + "</h2>"
    + (subtitle ? "<div class='muted' style='margin-top:2px'>" + esc(subtitle) + "</div>" : "")
    + "</div>"
    + "<button type='button' class='secondary' onclick=\\"openAdminPage('dash_overview')\\">&larr; Back to Dashboard</button>"
    + "</div>"
    + tabsHtml;
}

async function openAdminPage(pageId, resetFilters){
  currentAdminPage = pageId;
  selectedIds.clear();
  if(resetFilters !== false){
    adminPageState = { page: 1, pageSize: 12, q: "", status: "", fromDate: "", toDate: "" };
  }
  const backBtn = $("backToDashBtn");
  if(backBtn) backBtn.classList.toggle("hidden", pageId === "dash_overview");

  const meta = PAGE_META[pageId] || ["Admin", pageId];
  $("adminBreadcrumb").innerHTML = pageId === "dash_overview"
    ? "<b>Main Admin Dashboard</b>"
    : esc(meta[0]) + " &rsaquo; <b>" + esc(meta[1]) + "</b>";
  await renderAdminPage();
  try{ window.scrollTo({ top: 0, behavior: "smooth" }); }catch{}
}

function refreshCurrentAdminPage(){ return renderAdminPage(); }

function resetListFilters(){
  adminPageState.page = 1; adminPageState.q = ""; adminPageState.status = ""; adminPageState.fromDate = ""; adminPageState.toDate = "";
  renderAdminPage();
}

function applyListFilters(){
  adminPageState.page = 1;
  adminPageState.q = ($("fltQ")?.value || "").trim();
  adminPageState.status = ($("fltStatus")?.value || "");
  adminPageState.fromDate = ($("fltFrom")?.value || "");
  adminPageState.toDate = ($("fltTo")?.value || "");
  renderAdminPage();
}

function gotoPage(p){
  adminPageState.page = Math.max(1, Number(p) || 1);
  renderAdminPage();
}

function toggleRowSel(id, checked){
  if(checked) selectedIds.add(String(id)); else selectedIds.delete(String(id));
  updateBulkCount();
}

function toggleSelectAllRows(masterChecked){
  document.querySelectorAll("input.row-chk").forEach(function(c){
    c.checked = !!masterChecked;
    const id = c.getAttribute("data-id");
    if(masterChecked) selectedIds.add(id); else selectedIds.delete(id);
  });
  updateBulkCount();
}

function deselectAllRows(){
  selectedIds.clear();
  document.querySelectorAll("input.row-chk, input#chkSelectAll, input#chkSelectAllBtn").forEach(function(c){ c.checked = false; });
  updateBulkCount();
}

function updateBulkCount(){
  const lbl = $("bulkSelectedCount");
  if(lbl) lbl.textContent = "SELECTED: " + selectedIds.size;
  const bar = $("bulkActionBar");
  if(bar) bar.classList.toggle("hidden", selectedIds.size === 0 && !document.querySelector("input.row-chk"));
}

function renderFilterBar(statusOpts, extraHtml){
  const opts = (statusOpts || []).map(function(o){
    return "<option value='" + esc(o[0]) + "'" + (adminPageState.status === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>";
  }).join("");
  return "<div class='toolbar'>"
    + "<input id='fltQ' value='" + esc(adminPageState.q) + "' placeholder='Search tracking ID, order ID, txn ID, UTR, remark, customer, key, device...' onkeydown='if(event.keyCode===13)applyListFilters()'>"
    + (opts ? "<select id='fltStatus'>" + opts + "</select>" : "")
    + "<input id='fltFrom' type='date' value='" + esc(adminPageState.fromDate) + "' title='From Date'>"
    + "<input id='fltTo' type='date' value='" + esc(adminPageState.toDate) + "' title='To Date'>"
    + "<button type='button' onclick='applyListFilters()'>Search &amp; Filter</button>"
    + "<button type='button' class='secondary' onclick='resetListFilters()'>Clear</button>"
    + (extraHtml || "")
    + "</div>";
}

function renderBulkBar(entityType, allowedActions){
  const btns = [];
  if(allowedActions.indexOf("ENABLE") >= 0) btns.push("<button type='button' class='green' onclick=\\"runBulk('" + entityType + "','ENABLE')\\">ENABLE SELECTED</button>");
  if(allowedActions.indexOf("DISABLE") >= 0) btns.push("<button type='button' class='warn' onclick=\\"runBulk('" + entityType + "','DISABLE')\\">DISABLE SELECTED</button>");
  if(allowedActions.indexOf("APPROVE") >= 0) btns.push("<button type='button' class='green' onclick=\\"runBulk('" + entityType + "','APPROVE')\\">APPROVE SELECTED</button>");
  if(allowedActions.indexOf("REJECT") >= 0) btns.push("<button type='button' class='warn' onclick=\\"runBulk('" + entityType + "','REJECT')\\">REJECT SELECTED</button>");
  if(allowedActions.indexOf("CANCEL") >= 0) btns.push("<button type='button' class='warn' onclick=\\"runBulk('" + entityType + "','CANCEL')\\">CANCEL SELECTED</button>");
  if(allowedActions.indexOf("DELETE") >= 0) btns.push("<button type='button' class='danger' onclick=\\"runBulk('" + entityType + "','DELETE')\\">DELETE SELECTED</button>");
  if(allowedActions.indexOf("RESTORE") >= 0) btns.push("<button type='button' class='green' onclick=\\"runBulk('" + entityType + "','RESTORE')\\">RESTORE SELECTED</button>");
  if(allowedActions.indexOf("PERM_DELETE") >= 0) btns.push("<button type='button' class='danger' onclick=\\"confirmPermDelete('" + entityType + "')\\">PERMANENT DELETE</button>");
  if(allowedActions.indexOf("EXPORT") >= 0) btns.push("<button type='button' class='secondary' onclick=\\"exportSelectedCsv()\\">EXPORT SELECTED</button>");
  return "<div id='bulkActionBar' class='bulk-bar'>"
    + "<div><label style='display:inline-flex;align-items:center;gap:6px;margin:0'><input id='chkSelectAllBtn' type='checkbox' onchange='toggleSelectAllRows(this.checked)'> Select All</label> "
    + "<button type='button' class='secondary' onclick='deselectAllRows()'>Deselect All</button> "
    + "<b id='bulkSelectedCount' style='margin-left:6px;color:var(--accent)'>SELECTED: " + selectedIds.size + "</b></div>"
    + "<div>" + btns.join("") + "</div>"
    + "</div>";
}

function renderPager(pg){
  if(!pg) return "";
  return "<div class='pager'>"
    + "<span class='muted'>Showing page <b>" + pg.page + "</b> of <b>" + pg.totalPages + "</b> (" + pg.total + " records)</span>"
    + "<div>"
    + "<button type='button' class='secondary' " + (pg.page <= 1 ? "disabled" : "") + " onclick='gotoPage(" + (pg.page - 1) + ")'>Prev</button>"
    + "<button type='button' class='secondary' " + (pg.page >= pg.totalPages ? "disabled" : "") + " onclick='gotoPage(" + (pg.page + 1) + ")'>Next</button>"
    + "</div></div>";
}

function buildListQuery(){
  const p = new URLSearchParams();
  p.set("page", String(adminPageState.page));
  p.set("pageSize", String(adminPageState.pageSize));
  if(adminPageState.q) p.set("q", adminPageState.q);
  if(adminPageState.status) p.set("status", adminPageState.status);
  if(adminPageState.fromDate) p.set("fromDate", adminPageState.fromDate);
  if(adminPageState.toDate) p.set("toDate", adminPageState.toDate);
  return p;
}

async function runBulk(entityType, action, idsOverride){
  const ids = idsOverride || Array.from(selectedIds);
  if(!ids.length){ alert("Select at least one record first."); return; }
  const reason = (action === "REJECT" || action === "CANCEL")
    ? (prompt("Enter optional reason / note:") || "")
    : "";
  try{
    const d = await request("/admin/bulk", "POST", { entityType: entityType, action: action, ids: ids, reason: reason });
    selectedIds.clear();
    showToast(d.message || ("Action " + action + " completed (" + (d.affected || 0) + " record(s))."));
    await renderAdminPage();
  }catch(e){
    alert(e.message);
  }
}

function confirmPermDelete(entityType, idsOverride){
  const ids = idsOverride || Array.from(selectedIds);
  if(!ids.length){ alert("Select at least one record first."); return; }
  pendingPermDelete = { entityType: entityType, ids: ids };
  $("permDeleteCountNote").textContent = "Target records selected: " + ids.length + " (" + entityType + ")";
  $("permDeleteModal").classList.remove("hidden");
}
function closePermDeleteModal(){ pendingPermDelete = null; $("permDeleteModal").classList.add("hidden"); }
async function executeConfirmedPermDelete(){
  if(!pendingPermDelete) return;
  const payload = pendingPermDelete;
  closePermDeleteModal();
  await runBulk(payload.entityType, "PERMANENT_DELETE", payload.ids);
}

function exportSelectedCsv(){
  const exp = window.__lastExportData;
  if(!exp || !exp.rows || !exp.rows.length){ alert("No records to export."); return; }
  const rows = [];
  rows.push(exp.headers.map(function(h){ return '"' + String(h).replace(/"/g,'""') + '"'; }).join(","));
  exp.rows.forEach(function(item){
    if(selectedIds.size > 0 && !selectedIds.has(String(item.id))) return;
    rows.push(item.cols.map(function(c){ return '"' + String(c == null ? "" : c).replace(/"/g,'""') + '"'; }).join(","));
  });
  const blob = new Blob([rows.join("\\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = currentAdminPage + "_export.csv";
  a.click();
  setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1000);
}

function closeRecordModal(){ $("recordModal").classList.add("hidden"); $("recordModalBody").innerHTML = ""; }
function openRecordModal(title, html){
  $("recordModalTitle").textContent = title;
  $("recordModalBody").innerHTML = html;
  $("recordModal").classList.remove("hidden");
}

// ==========================================
// RENDER EACH DEDICATED MANAGEMENT PAGE
// ==========================================
async function renderAdminPage(){
  const target = $("adminPageContent");
  if(!target) return;
  window.__lastExportData = null;
  target.innerHTML = "<div class='panel'>Loading " + esc((PAGE_META[currentAdminPage] || ["",""])[1]) + "...</div>";
  try{
    if(currentAdminPage === "dash_overview") return await renderOverview(target);
    if(currentAdminPage === "dash_activity") return await renderLogsPage(target, "Recent Activity", "");
    if(currentAdminPage === "key_generate") return await renderGenerateKeyPage(target);
    if(["key_list","key_active","key_expired","key_revoked"].indexOf(currentAdminPage) >= 0) return await renderKeysPage(target);
    if(currentAdminPage === "key_requests") return await renderKeyRequestsPage(target, false);
    if(currentAdminPage === "key_history") return await renderKeyHistoryPage(target);
    if(currentAdminPage === "pkg_create") return await renderPackageCreatePage(target);
    if(currentAdminPage === "pkg_list" || currentAdminPage === "pkg_edit") return await renderPackagesPage(target, currentAdminPage === "pkg_edit");
    if(currentAdminPage === "pkg_history") return await renderPackageHistoryPage(target);
    if(currentAdminPage === "pay_settings") return await renderPaymentSettingsPage(target);
    if(["pay_requests","pay_tx","pay_ai","pay_history","pay_rejected"].indexOf(currentAdminPage) >= 0) return await renderPaymentsPage(target);
    if(["app_ultraloader","app_vpnapp","app_upload","app_published","app_history","app_downloads"].indexOf(currentAdminPage) >= 0) return await renderAppsPage(target);
    if(currentAdminPage === "usr_customers") return await renderCustomersPage(target);
    if(currentAdminPage === "usr_devices") return await renderDevicesPage(target);
    if(currentAdminPage === "usr_subadmins") return await renderSubadminsPage(target);
    if(currentAdminPage === "usr_subadmin_forms") return await renderSubadminFormsPage(target);
    if(currentAdminPage === "sys_flash") return await renderFlashPage(target);
    if(currentAdminPage === "sys_updates") return await renderUpdatesPage(target);
    if(currentAdminPage === "sys_logs") return await renderLogsPage(target, "Admin Activity Logs", "");
    if(currentAdminPage === "sys_deleted") return await renderDeletedRecordsPage(target);
    if(currentAdminPage === "sys_settings") return await renderSystemSettingsPage(target);
  }catch(e){
    target.innerHTML = "<div class='panel'><span class='badge badge-err'>ERROR</span> <span class='msg'>" + esc(e.message || "Load failed") + "</span></div>";
  }
}

function dashMenuCardHtml(targetPage, title, desc, iconSvg, badgeText){
  const arrowSvg = "<svg width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'><polyline points='9 18 15 12 9 6'/></svg>";
  return "<button type='button' class='dash-menu-card' onclick=\\"openAdminPage('" + targetPage + "')\\">"
    + "<div class='dash-menu-left'>"
    + "<div class='dash-menu-icon'>" + iconSvg + "</div>"
    + "<div class='dash-menu-text'>"
    + "<div class='dash-menu-title'>" + esc(title) + (badgeText ? " <span class='badge'>" + esc(badgeText) + "</span>" : "") + "</div>"
    + "<div class='dash-menu-desc'>" + esc(desc) + "</div>"
    + "</div></div>"
    + "<div class='dash-menu-arrow'>" + arrowSvg + "</div>"
    + "</button>";
}

async function renderOverview(target){
  const d = await request("/admin/overview");
  const s = d.stats || {};
  const actHtml = (d.recentActivity || []).map(function(a){
    return "<div class='item'><b>[" + esc(a.module) + "] " + esc(a.action) + "</b> &mdash; " + esc(a.summary) + " <span class='muted'>(" + esc((a.created_at || "").slice(0,19).replace("T"," ")) + ")</span></div>";
  }).join("") || "<div class='muted'>No recent activity recorded yet.</div>";

  const icKey = "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='#58d9ff' stroke-width='2'><path d='M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4'/></svg>";
  const icPkg = "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='#62f3bd' stroke-width='2'><path d='M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z'/><polyline points='3.27 6.96 12 12.01 20.73 6.96'/><line x1='12' y1='22.08' x2='12' y2='12'/></svg>";
  const icPay = "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='#ffd073' stroke-width='2'><rect x='2' y='5' width='20' height='14' rx='2'/><line x1='2' y1='10' x2='22' y2='10'/></svg>";
  const icApp = "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='#58d9ff' stroke-width='2'><path d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'/><polyline points='17 8 12 3 7 8'/><line x1='12' y1='3' x2='12' y2='15'/></svg>";
  const icSub = "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='#b28cff' stroke-width='2'><path d='M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2'/><circle cx='9' cy='7' r='4'/><path d='M23 21v-2a4 4 0 0 0-3-3.87'/><path d='M16 3.13a4 4 0 0 1 0 7.75'/></svg>";
  const icCust = "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='#62f3bd' stroke-width='2'><path d='M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2'/><circle cx='12' cy='7' r='4'/></svg>";
  const icDev = "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='#58d9ff' stroke-width='2'><rect x='5' y='2' width='14' height='20' rx='2' ry='2'/><line x1='12' y1='18' x2='12.01' y2='18'/></svg>";
  const icFlash = "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='#ffd073' stroke-width='2'><polygon points='13 2 3 14 12 14 11 22 21 10 12 10 13 2'/></svg>";
  const icUpd = "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='#62f3bd' stroke-width='2'><polyline points='23 4 23 10 17 10'/><path d='M20.49 15a9 9 0 1 1-2.12-9.36L23 10'/></svg>";
  const icLogs = "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='#ff9aa9' stroke-width='2'><path d='M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'/><polyline points='14 2 14 8 20 8'/><line x1='16' y1='13' x2='8' y2='13'/><line x1='16' y1='17' x2='8' y2='17'/></svg>";
  const icSet = "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='#c4daf3' stroke-width='2'><circle cx='12' cy='12' r='3'/><path d='M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'/></svg>";

  target.innerHTML = "<div class='dash-center'>"
    + "<div class='panel'>"
    + "<div style='display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px'>"
    + "<div><h2 style='margin:0'>Main Admin Dashboard</h2><p class='muted' style='margin:3px 0 0'>Select a management folder below to open its original management page.</p></div>"
    + "<button type='button' class='green' onclick=\\"openAdminPage('key_generate')\\">+ Generate Key</button>"
    + "</div>"
    + "<div class='kpi-grid' style='margin-top:14px;margin-bottom:6px'>"
    + "<div class='kpi' style='cursor:pointer' onclick=\\"openAdminPage('usr_customers')\\"><div class='lbl'>Total Customers</div><div class='val'>" + (s.totalCustomers || 0) + "</div></div>"
    + "<div class='kpi' style='cursor:pointer' onclick=\\"openAdminPage('key_active')\\"><div class='lbl'>Total Active Keys</div><div class='val'>" + (s.totalActiveKeys || 0) + "</div></div>"
    + "<div class='kpi' style='cursor:pointer' onclick=\\"openAdminPage('pay_requests')\\"><div class='lbl'>Pending Payments</div><div class='val'>" + (s.pendingPaymentRequests || 0) + "</div></div>"
    + "<div class='kpi' style='cursor:pointer' onclick=\\"openAdminPage('pay_tx')\\"><div class='lbl'>Total Transactions</div><div class='val'>" + (s.totalTransactions || 0) + "</div></div>"
    + "<div class='kpi' style='cursor:pointer' onclick=\\"openAdminPage('pkg_list')\\"><div class='lbl'>Total Packages</div><div class='val'>" + (s.totalPackages || 0) + "</div></div>"
    + "<div class='kpi' style='cursor:pointer' onclick=\\"openAdminPage('app_published')\\"><div class='lbl'>Published Files</div><div class='val'>" + (s.publishedAppVersions || 0) + "</div></div>"
    + "</div></div>"

    + "<div class='panel'>"
    + "<h3 style='margin:0 0 8px'>Management Folders</h3>"
    + "<div class='dash-menu-list'>"
    + dashMenuCardHtml("key_list", "Activation Key Management", "Generate keys, view all keys, Enable/Disable, Reset & Edit Validity, approve key requests, and check key history.", icKey, (s.totalActiveKeys || 0) + " active")
    + dashMenuCardHtml("pkg_list", "Package Management", "Create new pricing packages, edit rates & durations, enable/disable plans, and review package history.", icPkg, (s.totalPackages || 0) + " packages")
    + dashMenuCardHtml("pay_requests", "Payment Management", "Manage Receiver UPI ID & payment settings, review payment requests, inspect AI verification, and view payment history.", icPay, (s.pendingPaymentRequests || 0) + " pending")
    + dashMenuCardHtml("app_ultraloader", "Application Management", "Manage ULTRA LOADER and VPN APP files, preview, download, edit, replace binaries, publish, and control downloads.", icApp, (s.publishedAppVersions || 0) + " published")
    + dashMenuCardHtml("usr_subadmins", "Sub Admin Management", "Manage subadmin accounts, Sub Admin Forms submenu, wallet balances, custom pricing, WhatsApp link, and login history.", icSub, "")
    + dashMenuCardHtml("usr_customers", "Customer Management", "View customer profiles, total orders, issued activation keys, and cumulative spend.", icCust, (s.totalCustomers || 0) + " customers")
    + dashMenuCardHtml("usr_devices", "Device Management", "Inspect bound Android devices, OS versions, device models, last seen timestamps, and linked keys.", icDev, "")
    + dashMenuCardHtml("sys_flash", "Flash Message Management", "Configure Flash Pop-up Notice title, message, attachment URL or upload, and active toggle.", icFlash, "")
    + dashMenuCardHtml("sys_updates", "App Update Management", "Configure In-App OTA Update version code, version name, GitHub Releases APK URL, changelog, and force update.", icUpd, "")
    + dashMenuCardHtml("sys_logs", "Activity Logs & Deleted Records", "Audit Admin activity logs and restore or permanently delete archived keys, orders, packages, or app files.", icLogs, "")
    + dashMenuCardHtml("sys_settings", "System Settings & App Config", "Configure AI verification confidence thresholds, timestamp tolerance, and global key pricing.", icSet, "")
    + "</div></div>"

    + "<div class='panel'>"
    + "<div style='display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px'>"
    + "<h3 style='margin:0'>Recent Activity Summary</h3>"
    + "<button type='button' class='secondary' onclick=\\"openAdminPage('sys_logs')\\">View All Logs</button>"
    + "</div>"
    + actHtml + "</div>"
    + "</div>";
}

async function renderGenerateKeyPage(target){
  const pr = await request("/admin/pricing");
  cachedPlans = pr.plans || [];
  const opts = cachedPlans.filter(function(p){ return p.active; }).map(function(p){
    return "<option value='" + esc(p.id) + "'>" + esc(p.name) + " — " + fmtCurr(p.currency) + p.price + " (" + p.durationDays + "d)</option>";
  }).join("");
  target.innerHTML = ""
    + "<div class='panel'>" + renderModuleHeader("Activation Key Management", "keys", "Create a new activation key by package, custom duration, or exact expiry date.")
    + "<div class='grid'><div>"
    + "<label>Validity Mode</label>"
    + "<select id='mode' onchange='toggleAdminGenMode()'><option value='plan'>Select Package</option><option value='duration'>Custom Duration</option><option value='expiry'>Exact Expiry</option></select>"
    + "<select id='planSelect'>" + (opts || "<option value=''>No active packages</option>") + "</select>"
    + "<div id='customDurBox' class='hidden'><input id='days' type='number' min='0' value='30' placeholder='Days'><input id='hours' type='number' min='0' max='23' value='0' placeholder='Hours'><input id='minutes' type='number' min='0' max='59' value='0' placeholder='Minutes'></div>"
    + "<input id='expiry' class='hidden' type='datetime-local'>"
    + "</div><div>"
    + "<label>Customer Name / Ref (Optional)</label><input id='genCustName' placeholder='Customer name or ref'>"
    + "<label>Device Limit (1–99999)</label><input id='limit' type='number' min='1' max='99999' value='1'>"
    + "<label>Custom Key Suffix (optional)</label><input id='customSuffix' maxlength='80' placeholder='e.g. VIP2026'>"
    + "</div></div>"
    + "<button type='button' class='green' onclick='makeAdminKey()'>Generate Activation Key</button>"
    + "<pre id='newkey' class='msg'></pre><div id='keyGenActions'></div>"
    + "</div>";
}

function toggleAdminGenMode(){
  const m = $("mode").value;
  $("planSelect").classList.toggle("hidden", m !== "plan");
  $("customDurBox").classList.toggle("hidden", m !== "duration");
  $("expiry").classList.toggle("hidden", m !== "expiry");
}

async function makeAdminKey(){
  try{
    const m = $("mode").value;
    let body = { maxDevices: Number($("limit").value), customSuffix: $("customSuffix").value.trim(), customerName: ($("genCustName")?.value || "").trim(), requestId: crypto.randomUUID() };
    if(m === "plan") body.planId = $("planSelect").value;
    else if(m === "expiry") body.expiresAt = new Date($("expiry").value).toISOString();
    else body.durationMinutes = Number($("days").value)*1440 + Number($("hours").value)*60 + Number($("minutes").value);
    const d = await request("/admin/keys/generate", "POST", body);
    $("newkey").textContent = "Generated Key: " + d.key + "\\nPackage: " + d.planName + "\\nExpires: " + d.expiresAt;
    $("keyGenActions").innerHTML = "<button type='button' class='green' onclick=\\"copyKey('" + esc(d.key) + "')\\">COPY KEY</button>";
  }catch(e){
    $("newkey").textContent = e.message;
  }
}

let validityEditorState = null;

function fmtUtcShort(iso){
  if(!iso) return "-";
  const d = new Date(iso);
  if(Number.isNaN(d.getTime())) return String(iso);
  return d.toISOString().slice(0, 19).replace("T", " ") + " UTC";
}

function toDatetimeLocalValue(iso){
  const d = iso ? new Date(iso) : new Date(Date.now() + 86400000);
  const safe = Number.isNaN(d.getTime()) ? new Date(Date.now() + 86400000) : d;
  const pad = function(n){ return String(n).padStart(2, "0"); };
  return safe.getFullYear() + "-" + pad(safe.getMonth() + 1) + "-" + pad(safe.getDate()) + "T" + pad(safe.getHours()) + ":" + pad(safe.getMinutes());
}

async function renderKeysPage(target){
  const q = buildListQuery();
  if(currentAdminPage === "key_active") q.set("fixedStatus", "ACTIVE");
  else if(currentAdminPage === "key_expired") q.set("fixedStatus", "EXPIRED");
  else if(currentAdminPage === "key_revoked") q.set("fixedStatus", "REVOKED");
  const d = await request("/admin/keys?" + q.toString());
  const keys = d.keys || [];
  window.__lastExportData = {
    headers: ["Activation Key","Package","Devices","Customer","Status","Created Date","Expiry Date"],
    rows: keys.map(function(k){
      return {
        id: k.key_hint,
        cols: [k.key_hint, k.plan_name || k.plan_id || (k.duration_days + "d"), k.device_ids || (k.device_count + "/" + k.max_devices), k.customer_name || k.creator_username || k.owner_id || "-", k.status, (k.created_at || "").slice(0,10), (k.expires_at || "").slice(0,10)]
      };
    })
  };
  const itemsHtml = keys.map(function(k){
    const kid = esc(k.key_hint);
    const isDisabledOrRevoked = (k.status === "DISABLED" || k.status === "REVOKED");
    return "<div class='item'>"
      + "<div class='item-top'>"
      + "<div class='item-title'>"
      + "<input type='checkbox' class='row-chk' data-id='" + kid + "' onchange='toggleRowSel(this.dataset.id,this.checked)'>"
      + "<b>" + kid + "</b> " + badgeFor(k.status)
      + "</div>"
      + "<div class='muted'>Created: " + esc((k.created_at || "").slice(0,10)) + " | Expiry: <b>" + esc((k.expires_at || "").slice(0,10)) + "</b></div>"
      + "</div>"
      + "<div class='muted' style='margin-top:6px'>Package: <b>" + esc(k.plan_name || k.plan_id || (k.duration_days + "d")) + "</b> | Devices: " + esc(k.device_ids || (k.device_count + "/" + k.max_devices + " devices")) + " | Customer/Owner: " + esc(k.customer_name || k.creator_username || k.owner_id || "-") + "</div>"
      + "<div class='item-actions'>"
      + "<button type='button' class='secondary' onclick=\\"copyKey('" + kid + "')\\">Copy</button>"
      + "<button type='button' onclick=\\"viewKeyDetail('" + kid + "')\\">View Details</button>"
      + (isDisabledOrRevoked
          ? "<button type='button' class='green' onclick=\\"keyStatusAction('" + kid + "','ENABLE',false)\\">Enable</button>"
          : "<button type='button' class='warn' onclick=\\"keyStatusAction('" + kid + "','DISABLE',false)\\">Disable</button>"
            + "<button type='button' class='secondary' onclick=\\"keyStatusAction('" + kid + "','REVOKE',false)\\">Revoke</button>")
      + "<button type='button' onclick=\\"openValidityModal('" + kid + "')\\">Reset / Edit Validity</button>"
      + "<button type='button' class='danger' onclick=\\"runBulk('KEYS','DELETE',['" + kid + "'])\\">Delete</button>"
      + "</div></div>";
  }).join("") || "<div class='item muted'>No activation keys found.</div>";

  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Activation Key Management", "keys", "Manage activation keys, Enable/Disable status, and Reset / Edit Validity.")
    + (currentAdminPage === "key_list" ? renderFilterBar([["","All Statuses"],["ACTIVE","Active"],["DISABLED","Disabled"],["PROVISIONAL","Provisional"],["EXPIRED","Expired"],["REVOKED","Revoked"]]) : renderFilterBar([]))
    + renderBulkBar("KEYS", ["ENABLE","DISABLE","DELETE","PERM_DELETE","EXPORT"])
    + "<div class='vlist'>" + itemsHtml + "</div>"
    + renderPager(d.pagination) + "</div>";
  updateBulkCount();
}

async function keyStatusAction(key, action, refreshDetail){
  try{
    const d = await request("/admin/keys/status", "POST", { key: key, action: action });
    const label = action === "ENABLE" ? ("Key enabled (" + (d.status || "ACTIVE") + ")")
      : action === "DISABLE" ? "Key temporarily disabled"
      : "Key revoked";
    showToast(label);
    await renderAdminPage();
    if(refreshDetail) await viewKeyDetail(key);
  }catch(e){
    alert(e.message);
  }
}

async function toggleKeyStatus(key, revoked){
  return await keyStatusAction(key, revoked ? "REVOKE" : "ENABLE", false);
}

function buildValidityPanelHtml(k, standalone){
  validityEditorState = {
    key: k.key_hint,
    expiresAt: k.expires_at,
    status: k.status,
    disabled: Number(k.disabled) === 1,
    revoked: Number(k.revoked) === 1,
    mode: "ADD_DAYS",
    standalone: !!standalone
  };
  return "<div class='item' style='margin-top:12px;border-color:#2d5680'>"
    + "<h4 style='margin-bottom:6px;color:var(--accent)'>Reset / Edit Validity</h4>"
    + "<p class='muted' style='margin:0 0 8px'>Adjust expiry without generating a new key or deleting the key, customer, package, devices, or history.</p>"
    + "<div class='method-row'>"
    + "<button type='button' id='valTabAdd' class='method-btn selected' onclick=\\"setValidityMode('ADD_DAYS')\\">Add Days (+)</button>"
    + "<button type='button' id='valTabReduce' class='method-btn' onclick=\\"setValidityMode('REDUCE_DAYS')\\">Reduce Days (-)</button>"
    + "<button type='button' id='valTabCustom' class='method-btn' onclick=\\"setValidityMode('CUSTOM_DATE')\\">Custom Expiry Date</button>"
    + "</div>"
    + "<div id='valDaysPane'>"
    + "<div id='valQuickPresets' style='display:flex;flex-wrap:wrap;gap:6px;margin:6px 0'></div>"
    + "<label id='valDaysLabel'>Days to Add</label>"
    + "<input id='valDaysInput' type='number' min='1' max='36500' value='7' oninput='updateValidityPreview()' onchange='updateValidityPreview()'>"
    + "</div>"
    + "<div id='valCustomPane' class='hidden'>"
    + "<label>Custom Expiry Date &amp; Time</label>"
    + "<input id='valCustomDateInput' type='datetime-local' value='" + esc(toDatetimeLocalValue(k.expires_at)) + "' oninput='updateValidityPreview()' onchange='updateValidityPreview()'>"
    + "</div>"
    + "<label>Admin Note (Optional)</label>"
    + "<input id='valNoteInput' placeholder='Reason for validity update'>"
    + "<div class='item' style='margin:10px 0;background:#071322;border-color:#214b68'>"
    + "<div><b>Current Expiry:</b> <span id='valCurrExpiryLabel'>" + esc(fmtUtcShort(k.expires_at)) + "</span></div>"
    + "<div style='margin-top:4px'><b>Updated Expiry Preview:</b> <span id='valNewExpiryPreview' style='color:#62f3bd;font-weight:700'>-</span> <span id='valNewStatusPreview'></span></div>"
    + "</div>"
    + "<div style='display:flex;flex-wrap:wrap;gap:8px;align-items:center'>"
    + "<button type='button' class='green' onclick='saveKeyValidity()'>Save Validity Changes</button>"
    + (standalone ? "<button type='button' class='secondary' onclick=\\"viewKeyDetail('" + esc(k.key_hint) + "')\\">Open Full Key Details</button>" : "")
    + "</div>"
    + "<p id='valEditorMsg' class='msg' style='margin-top:8px'></p>"
    + "</div>";
}

function setValidityMode(mode){
  if(!validityEditorState) return;
  validityEditorState.mode = mode;
  $("valTabAdd")?.classList.toggle("selected", mode === "ADD_DAYS");
  $("valTabReduce")?.classList.toggle("selected", mode === "REDUCE_DAYS");
  $("valTabCustom")?.classList.toggle("selected", mode === "CUSTOM_DATE");
  $("valDaysPane")?.classList.toggle("hidden", mode === "CUSTOM_DATE");
  $("valCustomPane")?.classList.toggle("hidden", mode !== "CUSTOM_DATE");
  const lbl = $("valDaysLabel");
  if(lbl) lbl.textContent = mode === "REDUCE_DAYS" ? "Days to Reduce" : "Days to Add";
  const presets = $("valQuickPresets");
  if(presets && mode !== "CUSTOM_DATE"){
    const sign = mode === "REDUCE_DAYS" ? "-" : "+";
    const opts = mode === "REDUCE_DAYS" ? [1, 3, 7, 15, 30] : [1, 3, 7, 15, 30];
    presets.innerHTML = opts.map(function(n){
      return "<button type='button' class='secondary' onclick=\\"applyPresetDays(" + n + ")\\">" + sign + n + "d</button>";
    }).join("");
  }
  updateValidityPreview();
}

function applyPresetDays(n){
  const inp = $("valDaysInput");
  if(inp){ inp.value = String(n); }
  updateValidityPreview();
}

function updateValidityPreview(){
  if(!validityEditorState) return;
  const prevEl = $("valNewExpiryPreview");
  const stEl = $("valNewStatusPreview");
  if(!prevEl) return;

  const oldMs = Date.parse(validityEditorState.expiresAt);
  const nowMs = Date.now();
  let newMs = NaN;

  if(validityEditorState.mode === "ADD_DAYS"){
    const days = Number($("valDaysInput")?.value);
    if(Number.isFinite(days) && days > 0 && days <= 36500){
      const baseMs = (Number.isFinite(oldMs) && oldMs > nowMs) ? oldMs : nowMs;
      newMs = baseMs + Math.round(days * 86400000);
    }
  }else if(validityEditorState.mode === "REDUCE_DAYS"){
    const days = Number($("valDaysInput")?.value);
    if(Number.isFinite(days) && days > 0 && days <= 36500 && Number.isFinite(oldMs)){
      newMs = oldMs - Math.round(days * 86400000);
    }
  }else if(validityEditorState.mode === "CUSTOM_DATE"){
    const raw = $("valCustomDateInput")?.value;
    if(raw){
      const parsed = new Date(raw).getTime();
      if(Number.isFinite(parsed)) newMs = parsed;
    }
  }

  if(!Number.isFinite(newMs)){
    prevEl.textContent = "Enter a valid duration or date";
    if(stEl) stEl.innerHTML = "";
    return;
  }

  const nextIso = new Date(newMs).toISOString();
  prevEl.textContent = fmtUtcShort(nextIso);
  let nextSt = "ACTIVE";
  if(validityEditorState.revoked) nextSt = "REVOKED";
  else if(validityEditorState.disabled) nextSt = "DISABLED";
  else if(newMs <= nowMs) nextSt = "EXPIRED";
  else if(validityEditorState.status === "PROVISIONAL") nextSt = "PROVISIONAL";
  if(stEl) stEl.innerHTML = badgeFor(nextSt);
}

async function saveKeyValidity(){
  if(!validityEditorState) return;
  const msgEl = $("valEditorMsg");
  try{
    const body = { key: validityEditorState.key, mode: validityEditorState.mode, note: $("valNoteInput")?.value?.trim() || "" };
    if(validityEditorState.mode === "CUSTOM_DATE"){
      const raw = $("valCustomDateInput")?.value;
      if(!raw) throw Error("Select a custom expiry date");
      body.expiresAt = new Date(raw).toISOString();
    }else{
      const days = Number($("valDaysInput")?.value);
      if(!Number.isFinite(days) || days <= 0) throw Error("Enter valid number of days");
      body.days = days;
    }
    if(msgEl) msgEl.textContent = "Saving validity changes...";
    const d = await request("/admin/keys/validity", "POST", body);
    validityEditorState.expiresAt = d.expiresAt;
    validityEditorState.status = d.status;
    if($("valCurrExpiryLabel")) $("valCurrExpiryLabel").textContent = fmtUtcShort(d.expiresAt);
    if($("kdCurrentExpiry")) $("kdCurrentExpiry").textContent = fmtUtcShort(d.expiresAt);
    showToast("Key validity updated to " + d.expiresAt.slice(0, 10));
    await renderAdminPage();
    if(validityEditorState.standalone){
      if(msgEl) msgEl.textContent = "Saved! New expiry: " + fmtUtcShort(d.expiresAt);
      updateValidityPreview();
    }else{
      await viewKeyDetail(validityEditorState.key);
    }
  }catch(e){
    if(msgEl) msgEl.textContent = e.message;
  }
}

async function openValidityModal(key){
  try{
    const d = await request("/admin/keys/detail?key=" + encodeURIComponent(key));
    const k = d.key;
    const isDisabledOrRevoked = (k.status === "DISABLED" || k.status === "REVOKED");
    const statusControls = ""
      + "<div class='item' style='display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px'>"
      + "<div><b>Key:</b> " + esc(k.key_hint) + " | <b>Status:</b> " + badgeFor(k.status) + "<br>"
      + "<span class='muted'>Package: " + esc(k.plan_name || k.plan_id || "-") + " | Customer: " + esc(k.customer_name || "-") + " | Devices: " + (d.devices || []).length + "/" + k.max_devices + "</span></div>"
      + "<div>"
      + (isDisabledOrRevoked
          ? "<button type='button' class='green' onclick=\\"keyStatusAction('" + esc(k.key_hint) + "','ENABLE',false).then(function(){ openValidityModal('" + esc(k.key_hint) + "'); })\\">Enable Key</button>"
          : "<button type='button' class='warn' onclick=\\"keyStatusAction('" + esc(k.key_hint) + "','DISABLE',false).then(function(){ openValidityModal('" + esc(k.key_hint) + "'); })\\">Disable Key</button>")
      + "</div></div>";
    openRecordModal("Reset / Edit Validity — " + k.key_hint, statusControls + buildValidityPanelHtml(k, true));
    setValidityMode("ADD_DAYS");
  }catch(e){
    alert(e.message);
  }
}

async function viewKeyDetail(key){
  const d = await request("/admin/keys/detail?key=" + encodeURIComponent(key));
  const k = d.key;
  const isDisabledOrRevoked = (k.status === "DISABLED" || k.status === "REVOKED");
  const devs = (d.devices || []).map(function(x){ return "<div class='item'>" + esc(x.device_id) + " (" + esc(x.device_name || x.device_model || "-") + ") &bull; Last seen: " + esc(fmtUtcShort(x.last_seen)) + "</div>"; }).join("") || "<div class='muted'>No bound devices.</div>";
  const txs = (d.transactions || []).map(function(t){
    return "<div class='item'><b>" + esc(t.action_type) + "</b> &bull; " + esc(fmtUtcShort(t.created_at)) + "<br><span class='muted'>" + esc(t.note || "-") + "</span>"
      + (t.previous_expires_at || t.new_expires_at ? "<div class='muted'>Expiry: " + esc((t.previous_expires_at || "-").slice(0,19).replace("T"," ")) + " &rarr; " + esc((t.new_expires_at || "-").slice(0,19).replace("T"," ")) + "</div>" : "")
      + "</div>";
  }).join("") || "<div class='muted'>No key history recorded.</div>";

  const controlsHtml = ""
    + "<div style='display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px'>"
    + "<button type='button' class='green' onclick=\\"copyKey('" + esc(k.key_hint) + "')\\">COPY KEY</button>"
    + (isDisabledOrRevoked
        ? "<button type='button' class='green' onclick=\\"keyStatusAction('" + esc(k.key_hint) + "','ENABLE',true)\\">Enable Key</button>"
        : "<button type='button' class='warn' onclick=\\"keyStatusAction('" + esc(k.key_hint) + "','DISABLE',true)\\">Disable Key</button>")
    + (k.status !== "REVOKED"
        ? "<button type='button' class='secondary' onclick=\\"keyStatusAction('" + esc(k.key_hint) + "','REVOKE',true)\\">Revoke Key</button>"
        : "")
    + "<button type='button' class='secondary' onclick=\\"toggleKeySettingsEditor()\\">Edit Device Limit / Customer</button>"
    + "<button type='button' class='danger' onclick=\\"closeRecordModal();confirmPermDelete('KEYS',['" + esc(k.key_hint) + "'])\\">Permanent Delete</button>"
    + "</div>"
    + "<div id='kdSettingsBox' class='item hidden'>"
    + "<div class='grid'>"
    + "<div><label>Max Device Limit (1-99999)</label><input id='kdEditMaxDev' type='number' min='1' max='99999' value='" + esc(k.max_devices) + "'></div>"
    + "<div><label>Customer Name / Reference</label><input id='kdEditCustName' value='" + esc(k.customer_name || "") + "'></div>"
    + "</div>"
    + "<button type='button' class='green' onclick=\\"submitEditKeySettings('" + esc(k.key_hint) + "')\\">Save Settings</button>"
    + "</div>";

  openRecordModal("Activation Key — " + k.key_hint, ""
    + "<div class='item'>"
    + "<b>Key:</b> " + esc(k.key_hint) + " | <b>Status:</b> " + badgeFor(k.status) + "<br>"
    + "<b>Package:</b> " + esc(k.plan_name || k.plan_id || "-") + " (" + k.duration_days + "d) | <b>Customer:</b> " + esc(k.customer_name || "-") + " | <b>Owner:</b> " + esc(k.owner_id || "MAIN") + "<br>"
    + "<b>Created:</b> " + esc(fmtUtcShort(k.created_at)) + " | <b>Current Expiry:</b> <b id='kdCurrentExpiry' style='color:var(--accent)'>" + esc(fmtUtcShort(k.expires_at)) + "</b>"
    + (k.last_reset_at ? "<br><b>Last Validity Update:</b> " + esc(fmtUtcShort(k.last_reset_at)) : "")
    + "</div>"
    + controlsHtml
    + buildValidityPanelHtml(k, false)
    + "<h4 style='margin-top:12px'>Bound Devices (" + (d.devices || []).length + "/" + k.max_devices + ")</h4>" + devs
    + "<h4 style='margin-top:12px'>Key History</h4>" + txs);
  setValidityMode("ADD_DAYS");
}

function toggleKeySettingsEditor(){
  $("kdSettingsBox")?.classList.toggle("hidden");
}

async function submitEditKeySettings(key){
  const maxDevices = Number($("kdEditMaxDev")?.value);
  const customerName = $("kdEditCustName")?.value ?? "";
  try{
    await request("/admin/keys/update", "POST", { key: key, maxDevices: maxDevices, customerName: customerName });
    showToast("Activation key settings updated");
    await renderAdminPage();
    await viewKeyDetail(key);
  }catch(e){
    alert(e.message);
  }
}

async function editKeyModal(key){
  await viewKeyDetail(key);
  toggleKeySettingsEditor();
}

async function renderKeyRequestsPage(target){
  const q = buildListQuery();
  const d = await request("/admin/key-requests?" + q.toString());
  const reqs = d.requests || [];
  window.__lastExportData = {
    headers: ["Request ID","Customer","Package","Device ID","Status","Date"],
    rows: reqs.map(function(r){ return { id: r.id, cols: [r.id, r.customer_ref || r.requester_id || "-", r.plan_name, r.device_id || "-", r.status, (r.created_at || "").slice(0,10)] }; })
  };
  const itemsHtml = reqs.map(function(r){
    const id = esc(r.id);
    return "<div class='item'>"
      + "<div class='item-top'>"
      + "<div class='item-title'><input type='checkbox' class='row-chk' data-id='" + id + "' onchange='toggleRowSel(this.dataset.id,this.checked)'> <b>" + id + "</b> " + badgeFor(r.status) + "</div>"
      + "<div class='muted'>" + esc((r.created_at || "").slice(0,10)) + "</div>"
      + "</div>"
      + "<div class='muted' style='margin-top:6px'>Customer: <b>" + esc(r.customer_ref || r.requester_id || "-") + "</b> | Package: " + esc(r.plan_name) + " | Device: " + esc(r.device_id || "-") + "</div>"
      + "<div class='item-actions'>"
      + (r.status === "PENDING" ? "<button type='button' class='green' onclick=\\"runBulk('KEY_REQUESTS','APPROVE',['" + id + "'])\\">Approve</button><button type='button' class='warn' onclick=\\"runBulk('KEY_REQUESTS','CANCEL',['" + id + "'])\\">Cancel</button>" : "")
      + "<button type='button' class='danger' onclick=\\"runBulk('KEY_REQUESTS','DELETE',['" + id + "'])\\">Delete</button>"
      + "</div></div>";
  }).join("") || "<div class='item muted'>No key requests found.</div>";

  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Activation Key Management", "keys", "Approve, cancel, or archive public key requests.")
    + renderFilterBar([["","All Statuses"],["PENDING","Pending"],["APPROVED","Approved"],["CANCELLED","Cancelled"]])
    + renderBulkBar("KEY_REQUESTS", ["APPROVE","CANCEL","DELETE","PERM_DELETE","EXPORT"])
    + "<div class='vlist'>" + itemsHtml + "</div>"
    + renderPager(d.pagination) + "</div>";
  updateBulkCount();
}

async function renderKeyHistoryPage(target){
  const q = buildListQuery();
  const d = await request("/admin/key-transactions?" + q.toString());
  const itemsHtml = (d.transactions || []).map(function(t){
    return "<div class='item'>"
      + "<div class='item-top'><div><b>" + esc(t.action_type) + "</b> &mdash; <b>" + esc(t.key_hint) + "</b></div>"
      + "<div class='muted'>" + esc((t.created_at || "").slice(0,19).replace("T"," ")) + "</div></div>"
      + "<div class='muted' style='margin-top:5px'>Package: " + esc(t.plan_name || "-") + " | Actor/Owner: " + esc(t.owner_name || t.owner_id) + (t.note ? " | " + esc(t.note) : "") + "</div>"
      + "</div>";
  }).join("") || "<div class='item muted'>No activation key history records.</div>";
  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Activation Key Management", "keys", "Audit trail of key creations, status updates, resets, and validity changes.") + renderFilterBar([])
    + "<div class='vlist'>" + itemsHtml + "</div>"
    + renderPager(d.pagination) + "</div>";
}

async function renderPackageCreatePage(target){
  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Package Management", "packages", "Create a new pricing package for the public store and admin tools.")
    + "<div class='grid'>"
    + "<div><label>Package Name</label><input id='newPkgName' placeholder='e.g. 60 Days VIP'></div>"
    + "<div><label>Duration (Days)</label><input id='newPkgDays' type='number' min='1' placeholder='30'></div>"
    + "<div><label>Price</label><input id='newPkgPrice' type='number' min='0' placeholder='400'></div>"
    + "<div><label>Currency</label><select id='newPkgCurr'><option value='INR'>INR (₹)</option><option value='USD'>USD ($)</option></select></div>"
    + "</div><label>Description / Label</label><input id='newPkgDesc' placeholder='Optional package details'>"
    + "<label><input id='newPkgActive' type='checkbox' checked> Enable Immediately</label><br>"
    + "<button type='button' class='green' onclick='submitNewPackage()'>Create Package</button>"
    + "<p id='pkgCreateMsg' class='msg'></p></div>";
}

async function submitNewPackage(){
  try{
    const d = await request("/admin/packages", "POST", {
      name: $("newPkgName").value.trim(), durationDays: Number($("newPkgDays").value),
      price: Number($("newPkgPrice").value), currency: $("newPkgCurr").value,
      description: $("newPkgDesc").value.trim(), active: $("newPkgActive").checked
    });
    $("pkgCreateMsg").textContent = "Created package: " + d.plan.name + " (v" + d.version + ")";
    showToast("Package created");
  }catch(e){ $("pkgCreateMsg").textContent = e.message; }
}

async function renderPackagesPage(target, editMode){
  const q = buildListQuery();
  const d = await request("/admin/packages?" + q.toString());
  const pkgs = d.packages || [];
  window.__lastExportData = {
    headers: ["Package Name","Duration","Price","Currency","Status","Updated Date"],
    rows: pkgs.map(function(p){ return { id: p.id, cols: [p.name, p.durationDays + " Days", p.price, p.currency, p.active ? "ACTIVE" : "DISABLED", (p.updatedAt || "").slice(0,10)] }; })
  };
  const itemsHtml = pkgs.map(function(p){
    const id = esc(p.id);
    return "<div class='item'>"
      + "<div class='item-top'>"
      + "<div class='item-title'><input type='checkbox' class='row-chk' data-id='" + id + "' onchange='toggleRowSel(this.dataset.id,this.checked)'> <b>" + esc(p.name) + "</b> " + badgeFor(p.active ? "ACTIVE" : "DISABLED") + "</div>"
      + "<div class='muted'>Updated: " + esc((p.updatedAt || "").slice(0,10)) + "</div>"
      + "</div>"
      + "<div class='muted' style='margin-top:6px'>Duration: <b>" + p.durationDays + " Days</b> | Price: <b>" + fmtCurr(p.currency) + p.price + " " + esc(p.currency) + "</b>" + (p.description ? " | " + esc(p.description) : "") + "</div>"
      + "<div class='item-actions'>"
      + "<button type='button' onclick=\\"openEditPackageModal('" + id + "')\\">Edit</button>"
      + "<button type='button' class='" + (p.active ? "warn" : "green") + "' onclick=\\"togglePkgActive('" + id + "'," + (!p.active) + ")\\">" + (p.active ? "Disable" : "Enable") + "</button>"
      + "<button type='button' class='danger' onclick=\\"runBulk('PACKAGES','DELETE',['" + id + "'])\\">Delete</button>"
      + "</div></div>";
  }).join("") || "<div class='item muted'>No packages found.</div>";

  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Package Management", "packages", editMode ? "Edit live package pricing, duration, and visibility." : "Manage live packages shown on the Public Buy page.")
    + renderFilterBar([["","All"],["ACTIVE","Active"],["DISABLED","Disabled"]], "<button type='button' class='green' onclick=\\"openAdminPage('pkg_create')\\">+ New Package</button>")
    + renderBulkBar("PACKAGES", ["DELETE","PERM_DELETE","EXPORT"])
    + "<div class='vlist'>" + itemsHtml + "</div>"
    + renderPager(d.pagination) + "</div>";
  cachedPlans = pkgs;
  updateBulkCount();
}

function openEditPackageModal(id){
  const p = cachedPlans.find(function(x){ return x.id === id; });
  if(!p) return;
  openRecordModal("Edit Package — " + p.name, ""
    + "<label>Package Name</label><input id='edPkgName' value='" + esc(p.name) + "'>"
    + "<label>Duration (Days)</label><input id='edPkgDays' type='number' min='1' value='" + p.durationDays + "'>"
    + "<label>Price</label><input id='edPkgPrice' type='number' min='0' value='" + p.price + "'>"
    + "<label>Currency</label><select id='edPkgCurr'><option value='INR'" + (p.currency==="INR"?" selected":"") + ">INR (₹)</option><option value='USD'" + (p.currency==="USD"?" selected":"") + ">USD ($)</option></select>"
    + "<label>Description</label><input id='edPkgDesc' value='" + esc(p.description || "") + "'>"
    + "<label><input id='edPkgAct' type='checkbox'" + (p.active ? " checked" : "") + "> Enabled</label><br>"
    + "<button type='button' class='green' onclick=\\"saveEditedPackage('" + esc(id) + "')\\">Save Changes</button>");
}

async function saveEditedPackage(id){
  await request("/admin/packages", "POST", {
    id: id, name: $("edPkgName").value.trim(), durationDays: Number($("edPkgDays").value),
    price: Number($("edPkgPrice").value), currency: $("edPkgCurr").value,
    description: $("edPkgDesc").value.trim(), active: $("edPkgAct").checked
  });
  closeRecordModal(); showToast("Package updated"); renderAdminPage();
}

async function togglePkgActive(id, active){
  await request("/admin/packages/status", "POST", { id: id, active: active });
  showToast(active ? "Package enabled" : "Package disabled"); renderAdminPage();
}

async function renderPackageHistoryPage(target){
  const q = buildListQuery();
  const d = await request("/admin/packages/history?" + q.toString());
  const itemsHtml = (d.history || []).map(function(h){
    return "<div class='item'>"
      + "<div class='item-top'><div><b>" + esc(h.package_name) + "</b> &mdash; <span class='badge'>" + esc(h.action) + "</span></div>"
      + "<div class='muted'>" + esc((h.created_at || "").slice(0,19).replace("T"," ")) + "</div></div>"
      + "<div class='muted' style='margin-top:5px'>Snapshot: <b>" + fmtCurr(h.currency) + h.price + "</b> / " + h.duration_days + "d | Actor: " + esc(h.actor) + "</div>"
      + "</div>";
  }).join("") || "<div class='item muted'>No package history yet.</div>";
  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Package Management", "packages", "History of package creations, price/duration edits, and toggles.") + renderFilterBar([])
    + "<div class='vlist'>" + itemsHtml + "</div>"
    + renderPager(d.pagination) + "</div>";
}

async function renderPaymentsPage(target){
  const q = buildListQuery();
  if(currentAdminPage === "pay_requests") q.set("view", "requests");
  else if(currentAdminPage === "pay_tx") q.set("view", "transactions");
  else if(currentAdminPage === "pay_ai") q.set("view", "ai");
  else if(currentAdminPage === "pay_history") q.set("view", "history");
  else if(currentAdminPage === "pay_rejected") q.set("view", "rejected");

  const d = await request("/admin/purchases?" + q.toString());
  const purchases = d.purchases || [];
  const isAiPage = currentAdminPage === "pay_ai";
  window.__lastExportData = {
    headers: ["Tracking ID","Order ID","Customer / Device","Package","Amount","Remark","UTR / Txn ID","Payment Status","Tracking Status","Date"],
    rows: purchases.map(function(p){ return { id: p.orderId, cols: [p.paymentTrackingId || "-", p.orderId, p.customerRef || p.deviceId, p.packageName, fmtCurr(p.currency) + p.amount, p.uniqueRemark || "-", p.upiTxnRef || "-", p.paymentStatus, p.trackingStatus || p.verificationResult || "-", (p.createdAt || "").slice(0,10)] }; })
  };
  const itemsHtml = purchases.map(function(p){
    const id = esc(p.orderId);
    const tidHtml = p.paymentTrackingId ? (" <span class='badge'>" + esc(p.paymentTrackingId) + "</span>") : "";
    const trBadge = p.trackingStatus ? (" " + badgeFor(p.trackingStatus)) : "";
    const dupWarnBadge = p.duplicateScreenshotWarning
      ? " <span class='badge badge-err'>DUPLICATE IMAGE WARNING</span>"
      : "";
    const dupWarnLine = p.duplicateScreenshotWarning
      ? "<div class='msg' style='margin-top:4px;color:#ffd073'><b>Fraud Warning:</b> Screenshot SHA-256 matches earlier order(s): " + esc((p.duplicateScreenshotOrders || []).join(", ") || "previous upload") + ". Verify UTR/bank settlement before manual approval.</div>"
      : "";
    if(isAiPage){
      return "<div class='item'>"
        + "<div class='item-top'>"
        + "<div class='item-title'><input type='checkbox' class='row-chk' data-id='" + id + "' onchange='toggleRowSel(this.dataset.id,this.checked)'> <b>" + id + "</b>" + tidHtml + trBadge + " " + badgeFor(p.verificationResult) + " " + badgeFor(p.paymentStatus) + dupWarnBadge + "</div>"
        + "<div class='muted'>" + esc((p.createdAt || "").slice(0,10)) + "</div>"
        + "</div>"
        + "<div class='muted' style='margin-top:6px'>Customer: <b>" + esc(p.customerRef || p.deviceId) + "</b> | Package: " + esc(p.packageName) + " (<b>" + fmtCurr(p.currency) + p.amount + "</b>) | Key: " + esc(p.generatedKeyHint || "No key") + "</div>"
        + "<div class='muted' style='margin-top:4px'>UTR: <b>" + esc(p.upiTxnRef || "-") + "</b> (" + esc((p.paymentDate + " " + p.paymentTime).trim() || "-") + ") | Remark: " + esc(p.uniqueRemark || "-") + " | AI Conf: <b>" + (p.verificationConfidence || 0) + "%</b> | Manip: <b>" + (p.manipulationScore || 0) + "%</b> | Bank: <b>" + (p.bankVerified ? "Confirmed" : "Pending Settlement") + "</b></div>"
        + dupWarnLine
        + "<div class='item-actions'>"
        + "<button type='button' onclick=\\"openAiPaymentInspector('" + id + "')\\">View AI &amp; Review</button>"
        + (p.paymentStatus !== "Successful"
            ? "<button type='button' class='green' onclick=\\"adminOrderAction('" + id + "','APPROVE')\\">Approve</button>"
            : (!p.bankVerified ? "<button type='button' class='secondary' onclick=\\"adminOrderAction('" + id + "','APPROVE')\\">Mark Bank Confirmed</button>" : ""))
        + (p.generatedKeyHint && p.keyStatus !== "REVOKED" ? "<button type='button' class='warn' onclick=\\"adminOrderAction('" + id + "','REVOKE')\\">Revoke Key</button>" : "")
        + (p.generatedKeyHint && p.keyStatus === "REVOKED" ? "<button type='button' class='green' onclick=\\"adminOrderAction('" + id + "','ENABLE')\\">Enable Key</button>" : "")
        + (p.paymentStatus !== "Rejected" ? "<button type='button' class='warn' onclick=\\"adminOrderAction('" + id + "','REJECT')\\">Reject</button>" : "")
        + "<button type='button' class='danger' onclick=\\"runBulk('PAYMENTS','DELETE',['" + id + "'])\\">Delete</button>"
        + "</div></div>";
    }
    return "<div class='item'>"
      + "<div class='item-top'>"
      + "<div class='item-title'><input type='checkbox' class='row-chk' data-id='" + id + "' onchange='toggleRowSel(this.dataset.id,this.checked)'> <b>" + id + "</b>" + tidHtml + trBadge + " " + badgeFor(p.paymentStatus) + (p.verificationResult && p.verificationResult !== "NONE" ? " " + badgeFor(p.verificationResult) : "") + dupWarnBadge + "</div>"
      + "<div class='muted'>" + esc((p.createdAt || "").slice(0,10)) + "</div>"
      + "</div>"
      + "<div class='muted' style='margin-top:6px'>Customer: <b>" + esc(p.customerRef || p.deviceId) + "</b> | Package: " + esc(p.packageName) + " | Amount: <b>" + fmtCurr(p.currency) + p.amount + "</b> | Txn ID: " + esc(p.upiTxnRef || "-") + (p.uniqueRemark ? " | Remark: " + esc(p.uniqueRemark) : "") + "</div>"
      + dupWarnLine
      + "<div class='item-actions'>"
      + "<button type='button' onclick=\\"openAiPaymentInspector('" + id + "')\\">View Details &amp; Note</button>"
      + (p.paymentStatus !== "Successful" && p.paymentStatus !== "Cancelled" ? "<button type='button' class='green' onclick=\\"adminOrderAction('" + id + "','APPROVE')\\">Approve</button>" : "")
      + (p.paymentStatus === "Pending" || p.paymentStatus === "Pending Review" || p.verificationResult === "REVIEW REQUIRED" ? "<button type='button' class='warn' onclick=\\"adminOrderAction('" + id + "','CANCEL')\\">Cancel</button>" : "")
      + "<button type='button' class='danger' onclick=\\"runBulk('PAYMENTS','DELETE',['" + id + "'])\\">Delete</button>"
      + "</div></div>";
  }).join("") || "<div class='item muted'>No matching payment records.</div>";

  const activeUpi = d.recipientUpi || (publicPortalCfg.upiConfigured ? publicPortalCfg.upiId : "") || "Not Configured";
  const upiStrip = "<div class='item' style='display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;border-left:4px solid " + (d.upiConfigured === false && !d.recipientUpi ? "var(--danger)" : "var(--green)") + "'>"
    + "<div><b>Current Active UPI ID:</b> <span id='payActiveUpiBanner' style='color:var(--green2);font-weight:800'>" + esc(activeUpi) + "</span> <span class='muted'>(Single source of truth for Website, Android &amp; Sub Admin requests)</span></div>"
    + "<button type='button' class='secondary' onclick=\\"openAdminPage('pay_settings')\\">Manage / Verify UPI ID</button>"
    + "</div>";

  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Payment Management", "payments", "Configure receiver UPI ID, search Tracking IDs, inspect AI payment verification, and manage payment history.")
    + upiStrip
    + renderFilterBar([["","All Statuses"],["Pending","Pending"],["Pending Review","Pending Review"],["SCREENSHOT_MATCHED","Screenshot Matched"],["REVIEW REQUIRED","Review Required"],["Successful","Successful"],["Rejected","Rejected"],["Cancelled","Cancelled"],["Expired","Expired"]])
    + renderBulkBar("PAYMENTS", ["APPROVE","REJECT","CANCEL","DELETE","PERM_DELETE","EXPORT"])
    + "<div class='vlist'>" + itemsHtml + "</div>"
    + renderPager(d.pagination) + "</div>";
  updateBulkCount();
}

let pendingUpiVerification = null;

async function renderPaymentSettingsPage(target){
  pendingUpiVerification = null;
  const s = await request("/admin/payments/settings");
  const configured = !!s.upiConfigured && !!s.ownerUpiId;
  const curUpi = s.ownerUpiId || "";
  publicPortalCfg.upiConfigured = configured;
  publicPortalCfg.upiId = curUpi;
  publicPortalCfg.payeeName = s.payeeName || "";
  publicPortalCfg.upiVerificationStatus = s.verificationStatus || (configured ? "UNVERIFIED" : "UNCONFIGURED");
  const ai = s.aiVision || {};
  target.innerHTML = "<div class='panel'>"
    + renderModuleHeader("Payment Management", "payments", "Global UPI configuration (Single Source of Truth) and payment verification settings.")
    + "<div class='item' style='border-left:4px solid " + (configured ? "var(--green)" : "var(--danger)") + ";background:#0c2231'>"
    + "<div class='muted' style='text-transform:uppercase;font-size:11px;letter-spacing:.5px'>Current Active Receiver UPI ID</div>"
    + "<div id='payCurrentUpiDisplay' style='font-size:22px;font-weight:800;color:var(--green2);margin:4px 0'>" + esc(configured ? curUpi : "Not Configured") + "</div>"
    + "<div class='muted'>Receiver Name: <b id='payCurrentNameDisplay'>" + esc(s.payeeName || (configured ? "UPI NAME VERIFICATION UNAVAILABLE" : "Not Configured")) + "</b> "
    + badgeFor(s.verificationStatus || (configured ? "UNVERIFIED" : "UNCONFIGURED"))
    + (s.lastUpdatedAt ? " &bull; Last Updated: " + esc(fmtUtcShort(s.lastUpdatedAt)) : "")
    + "</div>"
    + "<div class='muted' style='margin-top:4px'>Applies immediately across Website Buy Panel, QR Payment, Android App, Sub Admin Panel &amp; Screenshot Verification.</div>"
    + "</div>"
    + "<div class='item' style='margin-top:12px'>"
    + "<h3 style='margin-top:0'>Update / Verify Receiver UPI ID</h3>"
    + "<label>Receiver UPI ID * (format: handle@provider)</label>"
    + "<input id='payOwnerUpiInput' value='" + esc(curUpi) + "' placeholder='e.g. merchant@bank'>"
    + "<label>Change Note (Optional, recorded in Admin Activity Logs)</label>"
    + "<input id='payUpiChangeNote' placeholder='Reason for updating receiver UPI ID'>"
    + "<div id='payUpiVerifyBox' class='item hidden' style='margin-top:8px;border-left:3px solid var(--accent)'></div>"
    + "<label style='display:flex;align-items:center;gap:8px;margin-top:8px;font-weight:600'>"
    + "<input id='payConfirmUnverifiedChk' type='checkbox'> Confirm &amp; Save even if live PSP receiver name verification is unavailable"
    + "</label>"
    + "<div style='margin-top:10px;display:flex;flex-wrap:wrap;gap:8px'>"
    + "<button id='verifyPayUpiBtn' type='button' class='secondary' onclick='verifyPaymentUpiId()'>PROCESS / VERIFY</button>"
    + "<button id='savePayUpiBtn' type='button' class='green' onclick='savePaymentUpiSettings()'>Confirm &amp; Save UPI Configuration</button>"
    + "<button type='button' onclick=\\"openAdminPage('pay_requests')\\">View Payment Requests</button>"
    + "<button type='button' class='secondary' onclick=\\"openAdminPage('pay_ai')\\">View Payment Verification</button>"
    + "<button type='button' class='secondary' onclick=\\"openAdminPage('pay_history')\\">View Payment History</button>"
    + "</div>"
    + "<p id='payUpiMsg' class='msg'></p>"
    + "</div>"
    + "<div class='item' style='margin-top:12px'>"
    + "<h4 style='margin-top:0'>Verification &amp; Retention Summary</h4>"
    + "<div class='muted'>AI Vision Service: "
    + (ai.workersAiBound
      ? ("<span class='badge badge-ok'>ACTIVE (WORKERS_AI PRIMARY)</span> &bull; Model: <code>" + esc(ai.workersAiModel || "@cf/moondream/moondream3.1-9B-A2B") + "</code>")
      : ai.active
        ? ("<span class='badge badge-warn'>ACTIVE (" + esc(ai.primaryProvider || "VISION") + ")</span>")
        : "<span class='badge badge-err'>WORKERS AI NOT BOUND</span>")
    + " &bull; Gemini: <span class='badge'>" + esc(ai.geminiStatus || (ai.geminiConfigured ? "CONFIGURED (OPTIONAL)" : "OPTIONAL / NOT CONFIGURED")) + "</span>"
    + " &bull; Confidence Threshold: <b>" + esc(s.aiConfidenceThreshold || 75) + "%</b> &bull; Timestamp Tolerance: <b>" + esc(s.paymentTimeToleranceSec || 120) + "s</b> &bull; Screenshot Retention: <b>" + esc(s.screenshotRetentionDays || 60) + " days</b> "
    + "<button type='button' class='secondary' style='margin-left:8px' onclick=\\"openAdminPage('sys_settings')\\">Tune AI Thresholds</button></div>"
    + "</div>"
    + "</div>";
}

async function verifyPaymentUpiId(){
  const btn = $("verifyPayUpiBtn");
  const msg = $("payUpiMsg");
  const box = $("payUpiVerifyBox");
  const nextUpi = ($("payOwnerUpiInput")?.value || "").trim().toLowerCase();
  if(!nextUpi || !/^[a-z0-9._-]{2,}@[a-z0-9.-]{2,}$/.test(nextUpi)){
    if(msg) msg.textContent = "Enter a valid UPI ID (format: handle@provider).";
    return;
  }
  if(btn) btn.disabled = true;
  if(msg) msg.textContent = "Verifying UPI ID with PSP verification API...";
  try{
    const d = await request("/admin/payments/upi/verify", "POST", { upiId: nextUpi });
    pendingUpiVerification = d;
    if(box){
      box.classList.remove("hidden");
      if(d.verified && d.receiverName){
        box.innerHTML = "<span class='badge badge-ok'>VERIFIED</span> Receiver Name: <b>" + esc(d.receiverName) + "</b> (" + esc(d.provider || "PSP") + ")";
      }else{
        box.innerHTML = "<span class='badge badge-warn'>UPI NAME VERIFICATION UNAVAILABLE</span> "
          + esc(d.statusMessage || "PSP name lookup unavailable or unconfigured.")
          + " Tick the confirmation checkbox below if you want to save this UPI ID as Unverified.";
      }
    }
    if(msg) msg.textContent = d.verified ? ("Verified receiver: " + d.receiverName) : "UPI NAME VERIFICATION UNAVAILABLE";
  }catch(e){
    pendingUpiVerification = null;
    if(msg) msg.textContent = e.message || "UPI verification failed";
  }finally{
    if(btn) btn.disabled = false;
  }
}

async function savePaymentUpiSettings(){
  const btn = $("savePayUpiBtn");
  const msg = $("payUpiMsg");
  const nextUpi = ($("payOwnerUpiInput")?.value || "").trim().toLowerCase();
  const note = ($("payUpiChangeNote")?.value || "").trim();
  const confirmUnverified = !!$("payConfirmUnverifiedChk")?.checked;
  if(!nextUpi || !/^[a-z0-9._-]{2,}@[a-z0-9.-]{2,}$/.test(nextUpi)){
    if(msg) msg.textContent = "Enter a valid UPI ID (format: handle@provider).";
    return;
  }
  if(btn) btn.disabled = true;
  if(msg) msg.textContent = "Saving updated UPI configuration...";
  try{
    const verificationToken = (pendingUpiVerification && pendingUpiVerification.upiId === nextUpi) ? (pendingUpiVerification.verificationToken || "") : "";
    const d = await request("/admin/payments/settings", "POST", {
      ownerUpiId: nextUpi,
      note: note,
      verificationToken: verificationToken,
      confirmUnverified: confirmUnverified
    });
    const savedUpi = d.ownerUpiId || nextUpi;
    publicPortalCfg.upiConfigured = true;
    publicPortalCfg.upiId = savedUpi;
    publicPortalCfg.payeeName = d.payeeName || "";
    publicPortalCfg.upiVerificationStatus = d.verificationStatus || "UNVERIFIED";
    renderPubUpiStatusUi();
    if($("payCurrentUpiDisplay")) $("payCurrentUpiDisplay").textContent = savedUpi;
    if($("payCurrentNameDisplay")) $("payCurrentNameDisplay").textContent = d.payeeName || "UPI NAME VERIFICATION UNAVAILABLE";
    if(subDashCache && subDashCache.paymentConfig) subDashCache.paymentConfig.upiId = savedUpi;
    if($("payUpiChangeNote")) $("payUpiChangeNote").value = "";
    if(msg) msg.textContent = "Saved active UPI ID " + savedUpi + " (" + (d.verificationStatus || "UNVERIFIED") + "). Live across Website, Android, and Sub Admin Panel.";
    showToast("UPI configuration saved: " + savedUpi);
  }catch(e){
    if(msg) msg.textContent = e.message || "Could not update UPI ID";
  }finally{
    if(btn) btn.disabled = false;
  }
}

async function openAiPaymentInspector(orderId){
  const d = await request("/admin/purchases/detail?orderId=" + encodeURIComponent(orderId));
  const p = d.purchase;
  const tr = d.trackingRecord || {};
  const ai = d.aiAnalysis || {};
  const ext = ai.extracted || {};
  const ts = ai.timestampComparison || {};
  const matchedOrders = Array.from(new Set([].concat(p.duplicateScreenshotOrders || [], d.matchedScreenshotOrders || []).filter(Boolean)));
  const hasDupShot = !!p.duplicateScreenshotWarning || matchedOrders.length > 0;
  let shotHtml = "<p class='muted'>No screenshot uploaded for this order.</p>";
  if(p.screenshotPurged){
    shotHtml = "<div class='item muted'>Screenshot binary purged after 60-day retention policy. Permanent tracking, verification summary, and activation records remain preserved.</div>";
  }else if(p.hasScreenshot){
    const sRes = await request("/admin/purchases/screenshot?orderId=" + encodeURIComponent(orderId) + "&format=json");
    const s = sRes.screenshot;
    shotZoomPct = 100;
    shotHtml = ""
      + "<div class='toolbar'>"
      + "<button type='button' onclick='adjustShotZoom(-25)'>Zoom Out (-)</button>"
      + "<button type='button' onclick='adjustShotZoom(25)'>Zoom In (+)</button>"
      + "<button type='button' class='secondary' onclick='resetShotZoom()'>Reset (100%)</button>"
      + "<span id='shotZoomLbl' class='badge'>100%</span>"
      + "</div>"
      + "<div class='shot-stage'><img id='inspectorShotImg' class='shot-img' style='width:100%' src='" + esc(s.dataUrl) + "' alt='Original Screenshot'></div>"
      + "<div class='muted' style='margin-top:4px'>Original Dimensions: " + s.width + "x" + s.height + " px | " + fmtBytes(s.byteSize) + " | SHA-256: " + esc(s.sha256Hash) + "</div>";
  }
  const logsHtml = (d.auditLogs || []).map(function(a){
    return "<div class='item' style='padding:6px 9px'>[" + esc(a.created_at) + "] <b>" + esc(a.actor) + "</b> &rarr; " + esc(a.action) + (a.reason ? " (" + esc(a.reason) + ")" : "") + "</div>";
  }).join("") || "<div class='muted'>No audit entries.</div>";

  const dupBanner = hasDupShot
    ? "<div class='item' style='border-left:4px solid var(--danger);background:#2b1118;margin-bottom:10px'>"
      + "<span class='badge badge-err'>DUPLICATE SCREENSHOT WARNING</span> "
      + "<b>Identical image SHA-256 detected across multiple orders:</b> " + esc(matchedOrders.join(", ") || "earlier submission")
      + "<div class='muted' style='margin-top:4px'>Check UTR / Transaction ID and your UPI/bank statement carefully before approving or rejecting manually.</div>"
      + "</div>"
    : "";

  const trackId = p.paymentTrackingId || tr.payment_tracking_id || "";
  const curReviewNote = p.manualReviewNote || tr.manual_review_note || "";

  openRecordModal("AI Payment Verification — " + p.orderId, ""
    + dupBanner
    + "<div class='grid'>"
    + "<div class='item'><b>Payment Tracking ID:</b> " + (trackId ? ("<code>" + esc(trackId) + "</code> <button type='button' class='secondary' style='padding:2px 6px;font-size:11px' onclick=\\"copyValue('" + esc(trackId) + "','Payment Tracking ID')\\">Copy</button>") : "None yet") + "<br>"
    + "<b>Customer / Device:</b> " + esc(p.customerRef || "-") + " / " + esc(p.deviceId) + "<br>"
    + "<b>Package:</b> " + esc(p.packageName) + " (" + fmtCurr(p.currency) + p.amount + ")<br>"
    + "<b>Unique Payment Remark:</b> " + esc(p.uniqueRemark || "-") + "<br>"
    + "<b>Receiver UPI:</b> " + esc(ext.receiverUpi || p.recipientUpi || "-") + "<br>"
    + "<b>Payer Info:</b> " + esc(p.payerInfo || ext.payerInfo || p.payerNameReference || "-") + "<br>"
    + "<b>UTR / Txn ID:</b> " + esc(p.upiTxnRef || "-") + "<br>"
    + "<b>Extracted Date/Time:</b> " + esc((p.paymentDate + " " + p.paymentTime).trim() || "-") + "<br>"
    + "<b>Timestamp Comparison:</b> " + esc(ts.note || "N/A") + (ts.deltaSeconds !== null && ts.deltaSeconds !== undefined ? " (" + ts.deltaSeconds + "s)" : "") + "</div>"
    + "<div class='item'><b>Tracking Status:</b> " + badgeFor(p.trackingStatus || "-") + "<br>"
    + "<b>Verification Status:</b> " + badgeFor(p.verificationResult) + " | <b>Order Status:</b> " + badgeFor(p.paymentStatus) + "<br>"
    + "<b>Bank Settlement:</b> " + (p.bankVerified ? "<span class='badge badge-ok'>Confirmed</span>" : "<span class='badge badge-warn'>Not Bank Confirmed</span>") + "<br>"
    + "<b>Confidence:</b> " + (p.verificationConfidence || 0) + "% | <b>Manipulation Score:</b> " + (p.manipulationScore || 0) + "%<br>"
    + "<b>AI Analyzer:</b> " + esc(ai.analyzerSource || "-") + (ai.modelUsed ? " &bull; <code>" + esc(ai.modelUsed) + "</code>" : "") + (ai.analyzerDiagnostic ? " (" + esc(ai.analyzerDiagnostic) + ")" : "") + "<br>"
    + "<b>Forensics Indicators:</b> " + esc((ai.manipIndicators || []).join("; ") || "None detected") + "<br>"
    + "<b>Generated Key:</b> " + esc(p.generatedKeyHint || "None")
    + (p.generatedKeyHint ? " <button type='button' class='secondary' onclick=\\"copyKey('" + esc(p.generatedKeyHint) + "')\\">Copy</button>" : "")
    + "</div></div>"
    + "<div class='item' style='margin:8px 0'>"
    + "<label style='margin-top:0'>Manual Review Note (visible on customer Tracking ID lookup)</label>"
    + "<textarea id='inspReviewNote' rows='2' placeholder='Optional status or clarification note for customer / audit...'>" + esc(curReviewNote) + "</textarea>"
    + "<button type='button' class='secondary' onclick=\\"saveManualReviewNote('" + esc(p.orderId) + "')\\">Save Manual Review Note</button>"
    + "<span id='inspReviewNoteMsg' class='msg' style='margin-left:8px'></span>"
    + "</div>"
    + "<div style='margin:8px 0;display:flex;flex-wrap:wrap;gap:6px'>"
    + (p.hasScreenshot && !p.screenshotPurged && p.paymentStatus !== "Successful" && p.paymentStatus !== "Cancelled" ? "<button type='button' class='secondary' onclick=\\"reverifyOrderScreenshot('" + esc(p.orderId) + "')\\">Re-run AI Verification</button>" : "")
    + (p.paymentStatus !== "Successful" ? "<button type='button' class='green' onclick=\\"adminOrderAction('" + esc(p.orderId) + "','APPROVE')\\">Approve Manually</button>" : (!p.bankVerified ? "<button type='button' class='secondary' onclick=\\"adminOrderAction('" + esc(p.orderId) + "','APPROVE')\\">Mark Bank Confirmed</button>" : ""))
    + (p.generatedKeyHint && p.keyStatus !== "REVOKED" ? "<button type='button' class='warn' onclick=\\"adminOrderAction('" + esc(p.orderId) + "','REVOKE')\\">Revoke Key</button>" : "")
    + (p.generatedKeyHint && p.keyStatus === "REVOKED" ? "<button type='button' class='green' onclick=\\"adminOrderAction('" + esc(p.orderId) + "','ENABLE')\\">Enable Key</button>" : "")
    + (p.paymentStatus !== "Rejected" ? "<button type='button' class='warn' onclick=\\"adminOrderAction('" + esc(p.orderId) + "','REJECT')\\">Reject Manually</button>" : "")
    + (p.paymentStatus !== "Cancelled" ? "<button type='button' class='secondary' onclick=\\"adminOrderAction('" + esc(p.orderId) + "','CANCEL')\\">Cancel Order</button>" : "")
    + "<button type='button' class='danger' onclick=\\"closeRecordModal();runBulk('PAYMENTS','DELETE',['" + esc(p.orderId) + "'])\\">Delete</button>"
    + "</div>"
    + shotHtml
    + "<h4 style='margin-top:12px'>Audit Trail</h4>" + logsHtml);
}

async function saveManualReviewNote(orderId){
  const note = ($("inspReviewNote")?.value || "").trim();
  const msg = $("inspReviewNoteMsg");
  if(msg) msg.textContent = "Saving...";
  try{
    await request("/admin/purchases/review-note", "POST", { orderId: orderId, note: note });
    if(msg) msg.textContent = "Saved!";
    showToast("Manual review note saved for " + orderId);
  }catch(e){
    if(msg) msg.textContent = e.message || "Could not save note";
  }
}

function adjustShotZoom(delta){
  shotZoomPct = Math.max(50, Math.min(400, shotZoomPct + delta));
  const img = $("inspectorShotImg");
  if(img) img.style.width = shotZoomPct + "%";
  if($("shotZoomLbl")) $("shotZoomLbl").textContent = shotZoomPct + "%";
}
function resetShotZoom(){ shotZoomPct = 100; adjustShotZoom(0); }

async function adminOrderAction(orderId, action){
  let upiTxnRef = "";
  if(action === "APPROVE"){
    upiTxnRef = prompt("Confirm or enter UPI UTR / Transaction ID (blank to keep existing):") || "";
  }
  const reason = prompt("Reason / Admin note for audit log:") || "";
  await request("/admin/purchases/decision", "POST", { orderId: orderId, action: action, reason: reason.trim(), upiTxnRef: upiTxnRef.trim() });
  closeRecordModal();
  showToast("Order " + orderId + " updated (" + action + ")");
  renderAdminPage();
}

async function reverifyOrderScreenshot(orderId){
  try{
    const res = await fetch("/api/admin/purchases/reverify", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
      body: JSON.stringify({ orderId: orderId })
    });
    const d = await res.json();
    if(res.ok && d.ok){
      showToast(d.activationKey ? ("Key issued: " + d.activationKey) : ("Verification status: " + (d.verificationStatus || d.verificationResult)));
    }else{
      showToast(d.error || "Verification requires manual review");
    }
    await openAiPaymentInspector(orderId);
    renderAdminPage();
  }catch(e){
    showToast(e.message || "AI re-verification failed");
  }
}

let uploadTargetSlot = "ULTRA_LOADER";
function openAddFileForm(slot){
  uploadTargetSlot = slot || "ULTRA_LOADER";
  openAdminPage("app_upload");
}

function previewSelectedFilesInfo(){
  const files = Array.from($("apkFile")?.files || []);
  const info = $("apkSelInfo");
  if(!info) return;
  if(!files.length){ info.textContent = "No files selected."; return; }
  const total = files.reduce(function(acc, f){ return acc + (f.size || 0); }, 0);
  info.textContent = files.length + " file(s) selected (" + fmtBytes(total) + "): " + files.map(function(f){ return f.name; }).join(", ");
  if(files.length === 1 && $("apkDisplayName") && !$("apkDisplayName").value.trim()){
    $("apkDisplayName").value = files[0].name.replace(/\\.[^/.]+$/, "");
  }
  if($("apkFileTypePreview")){
    const exts = files.map(function(f){ const p = f.name.split("."); return p.length > 1 ? "." + p.pop().toUpperCase() : "FILE"; });
    $("apkFileTypePreview").value = exts.join(", ");
  }
}

async function renderAppsPage(target){
  if(currentAdminPage === "app_upload"){
    target.innerHTML = "<div class='panel'>" + renderModuleHeader("Application Management", "apps", "Upload unlimited files separately into ULTRA LOADER or VPN APP.")
      + "<div class='grid'>"
      + "<div><label>Target Application Section</label><select id='apkSlot'><option value='ULTRA_LOADER'" + (uploadTargetSlot === "ULTRA_LOADER" ? " selected" : "") + ">ULTRA LOADER</option><option value='VPN_APP'" + (uploadTargetSlot === "VPN_APP" ? " selected" : "") + ">VPN APP</option></select></div>"
      + "<div><label>File Display Name (Admin Title)</label><input id='apkDisplayName' placeholder='e.g. Ultra Loader v3 APK / Setup Guide PDF'></div>"
      + "<div><label>File Selection (Single or Multiple)</label><input id='apkFile' type='file' multiple onchange='previewSelectedFilesInfo()'></div>"
      + "<div><label>Detected File Type(s)</label><input id='apkFileTypePreview' readonly placeholder='Auto-detected on selection'></div>"
      + "<div><label>Version (Optional)</label><input id='apkVersion' placeholder='e.g. 2.4.0 (optional)'></div>"
      + "<div><label>Version Code (Optional)</label><input id='apkCode' type='number' min='1' value='1'></div>"
      + "</div>"
      + "<label>File Description (Optional)</label><textarea id='apkNotes' placeholder='Describe what this file is for, changelog, or install notes...'></textarea>"
      + "<p id='apkSelInfo' class='muted'>Select one or multiple files to upload.</p>"
      + "<label><input id='apkPublish' type='checkbox' checked> Publish to Customer Download Area immediately (keeps existing published files)</label>"
      + "<label><input id='apkDlEnabled' type='checkbox' checked> Enable Customer Download</label><br>"
      + "<div id='apkProgWrap' class='progress-track hidden'><div id='apkProgBar' class='progress-fill'></div></div>"
      + "<button id='apkUploadBtn' type='button' class='green' onclick='uploadAppFiles()'>Save &amp; Upload File(s)</button> "
      + "<button type='button' class='secondary' onclick=\\"openAdminPage(uploadTargetSlot==='VPN_APP'?'app_vpnapp':'app_ultraloader')\\">Back to App File List</button>"
      + "<pre id='apkUploadMsg' class='msg'></pre></div>";
    return;
  }

  const q = buildListQuery();
  let fixedSlot = "";
  if(currentAdminPage === "app_ultraloader") fixedSlot = "ULTRA_LOADER";
  if(currentAdminPage === "app_vpnapp") fixedSlot = "VPN_APP";
  if(fixedSlot) q.set("slot", fixedSlot);
  if(currentAdminPage === "app_published") q.set("publishedOnly", "1");

  const d = await request("/admin/apps?" + q.toString());
  const rels = d.releases || [];
  window.__lastExportData = {
    headers: ["App","Display Name","File Name","Type","Version","Size","Upload Date","Published","Download Enabled"],
    rows: rels.map(function(r){ return { id: r.id, cols: [r.appName, r.displayName || r.fileName, r.fileName, r.fileType || r.mimeType, r.versionNumber || "-", fmtBytes(r.fileSize), (r.releasedAt || r.createdAt || "").slice(0,10), r.isPublished ? "PUBLISHED" : "UNPUBLISHED", r.downloadEnabled ? "ON" : "OFF"] }; })
  };
  const itemsHtml = rels.map(function(r){
    const id = esc(r.id);
    const dlUrl = "/api/apps/download?releaseId=" + encodeURIComponent(r.id);
    const inlineBtn = isPreviewableFile(r.mimeType, r.fileName)
      ? "<button type='button' class='secondary' onclick=\\"previewAppFileModal('" + id + "','" + esc(r.displayName || r.fileName) + "','" + esc(r.mimeType) + "','" + esc(r.fileName) + "',true)\\">Preview</button>"
      : "";
    return "<div class='item'>"
      + "<div class='item-top'>"
      + "<div class='item-title'>"
      + "<input type='checkbox' class='row-chk' data-id='" + id + "' onchange='toggleRowSel(this.dataset.id,this.checked)'>"
      + "<span class='badge'>" + esc(r.appName) + "</span> "
      + "<b>" + esc(r.displayName || r.fileName) + "</b> "
      + badgeFor(r.isPublished ? "PUBLISHED" : "UNPUBLISHED") + " "
      + (r.downloadEnabled ? "<span class='badge badge-ok'>DL ON</span>" : "<span class='badge badge-err'>DL OFF</span>")
      + "</div>"
      + "<div class='muted'>" + fmtBytes(r.fileSize) + " &bull; " + esc((r.releasedAt || r.createdAt || "").slice(0, 10)) + "</div>"
      + "</div>"
      + "<div class='muted' style='margin-top:6px'>File: <b>" + esc(r.fileName) + "</b> | Type: " + esc(r.fileType || r.mimeType)
      + (r.versionNumber ? " | Version: <b>v" + esc(r.versionNumber) + "</b>" : "")
      + (r.releaseNotes ? " &mdash; " + esc(r.releaseNotes) : "") + "</div>"
      + "<div class='item-actions'>"
      + inlineBtn
      + "<a class='btn' href='" + dlUrl + "' download='" + esc(r.fileName) + "'>Download</a>"
      + "<button type='button' class='secondary' onclick=\\"openEditAppModal('" + id + "')\\">Edit</button>"
      + "<button type='button' class='secondary' onclick=\\"openReplaceAppModal('" + id + "','" + esc(r.displayName || r.fileName) + "')\\">Replace File</button>"
      + "<button type='button' class='" + (r.isPublished ? "warn" : "green") + "' onclick=\\"appReleaseAction('" + id + "','" + (r.isPublished ? "UNPUBLISH" : "PUBLISH") + "')\\">" + (r.isPublished ? "Unpublish" : "Publish") + "</button>"
      + "<button type='button' class='secondary' onclick=\\"appReleaseAction('" + id + "','TOGGLE_DL'," + (!r.downloadEnabled) + ")\\">" + (r.downloadEnabled ? "Disable DL" : "Enable DL") + "</button>"
      + "<button type='button' class='danger' onclick=\\"runBulk('APPS','DELETE',['" + id + "'])\\">Delete</button>"
      + "</div></div>";
  }).join("") || "<div class='item muted'>No files uploaded in this view yet. Click + ADD FILE (+) to upload.</div>";

  window.__lastAppReleases = rels;
  const addSlot = fixedSlot || "ULTRA_LOADER";
  const slotBtns = fixedSlot
    ? "<button type='button' class='green' onclick=\\"openAddFileForm('" + addSlot + "')\\">+ ADD FILE (+)</button>"
    : "<button type='button' class='green' onclick=\\"openAddFileForm('ULTRA_LOADER')\\">+ ADD TO ULTRA LOADER</button><button type='button' class='green' onclick=\\"openAddFileForm('VPN_APP')\\">+ ADD TO VPN APP</button>";

  const slotFilterOpts = fixedSlot ? [] : [["","All Apps"],["ULTRA_LOADER","ULTRA LOADER"],["VPN_APP","VPN APP"]];

  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Application Management", "apps", "Manage ULTRA LOADER and VPN APP files, previews, replacements, and customer downloads.")
    + renderFilterBar(slotFilterOpts, slotBtns)
    + renderBulkBar("APPS", ["DELETE","PERM_DELETE","EXPORT"])
    + "<div class='vlist'>" + itemsHtml + "</div>"
    + renderPager(d.pagination) + "</div>";
  updateBulkCount();
}

function uploadSingleXhr(form, onProgress){
  return new Promise(function(resolve, reject){
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/admin/apps/upload");
    xhr.setRequestHeader("Authorization", "Bearer " + token);
    xhr.upload.onprogress = function(ev){ if(ev.lengthComputable && onProgress) onProgress(ev.loaded, ev.total); };
    xhr.onload = function(){
      let d = {};
      try{ d = JSON.parse(xhr.responseText || "{}"); }catch{ d = { error: "Invalid server response" }; }
      if(xhr.status >= 200 && xhr.status < 300 && d.ok) resolve(d);
      else reject(new Error(d.error || ("Upload failed (" + xhr.status + ")")));
    };
    xhr.onerror = function(){ reject(new Error("Network upload error")); };
    xhr.send(form);
  });
}

async function uploadAppFiles(){
  const files = Array.from($("apkFile")?.files || []);
  const msg = $("apkUploadMsg");
  if(!files.length){ msg.textContent = "Select at least one file first."; return; }
  const btn = $("apkUploadBtn");
  const progWrap = $("apkProgWrap"), progBar = $("apkProgBar");
  if(btn) btn.disabled = true;
  progWrap.classList.remove("hidden"); progBar.style.width = "5%";
  const appSlot = $("apkSlot").value;
  uploadTargetSlot = appSlot;
  const baseDisplay = ($("apkDisplayName")?.value || "").trim();
  const versionNumber = ($("apkVersion")?.value || "").trim();
  const versionCode = $("apkCode")?.value || "1";
  const releaseNotes = ($("apkNotes")?.value || "").trim();
  const publish = $("apkPublish")?.checked ? "true" : "false";
  const downloadEnabled = $("apkDlEnabled")?.checked ? "true" : "false";

  const results = [];
  let failCount = 0;
  for(let i = 0; i < files.length; i++){
    const f = files[i];
    msg.textContent = "Uploading file " + (i + 1) + " of " + files.length + ": " + f.name + "...";
    const displayName = files.length === 1
      ? (baseDisplay || f.name.replace(/\\.[^/.]+$/, ""))
      : (baseDisplay ? (baseDisplay + " - " + f.name) : f.name.replace(/\\.[^/.]+$/, ""));
    const form = new FormData();
    form.append("appSlot", appSlot);
    form.append("displayName", displayName);
    form.append("versionNumber", versionNumber);
    form.append("versionCode", versionCode);
    form.append("releaseNotes", releaseNotes);
    form.append("publish", publish);
    form.append("downloadEnabled", downloadEnabled);
    form.append("file", f, f.name);
    try{
      const d = await uploadSingleXhr(form, function(loaded, total){
        const pct = Math.round(((i + loaded / Math.max(1, total)) / files.length) * 100);
        progBar.style.width = Math.min(98, Math.max(5, pct)) + "%";
      });
      const rec = d.release || (d.releases && d.releases[0]);
      results.push("OK: " + (rec ? (rec.displayName + " (" + fmtBytes(rec.fileSize) + ")") : f.name));
    }catch(err){
      failCount++;
      results.push("ERROR (" + f.name + "): " + err.message);
    }
  }
  progBar.style.width = "100%";
  if(btn) btn.disabled = false;
  msg.textContent = results.join("\\n");
  if(failCount === 0){
    showToast(files.length + " file(s) uploaded to " + (appSlot === "VPN_APP" ? "VPN APP" : "ULTRA LOADER"));
    loadCustomerApps();
  }else{
    showToast("Upload finished with " + failCount + " error(s)");
  }
}

function openEditAppModal(id){
  const rec = (window.__lastAppReleases || []).find(function(x){ return x.id === id; });
  if(!rec) return;
  openRecordModal("Edit File Details", ""
    + "<label>Display Name</label><input id='editAppName' value='" + esc(rec.displayName || rec.fileName) + "'>"
    + "<label>Description / Notes</label><textarea id='editAppDesc'>" + esc(rec.releaseNotes || "") + "</textarea>"
    + "<label>Version (Optional)</label><input id='editAppVer' value='" + esc(rec.versionNumber || "") + "'>"
    + "<button type='button' class='green' onclick=\\"saveEditAppFile('" + esc(id) + "')\\">Save Changes</button>");
}

async function saveEditAppFile(id){
  await request("/admin/apps/update", "POST", {
    id: id,
    displayName: $("editAppName").value.trim(),
    releaseNotes: $("editAppDesc").value.trim(),
    versionNumber: $("editAppVer").value.trim()
  });
  closeRecordModal();
  showToast("File metadata updated");
  renderAdminPage();
}

function openReplaceAppModal(id, title){
  openRecordModal("Replace Uploaded File", ""
    + "<p class='muted'>Replace binary file for <b>" + esc(title) + "</b>. Existing record, metadata, and other uploaded files remain intact.</p>"
    + "<label>Select New File</label><input id='repAppFile' type='file'>"
    + "<button type='button' class='green' onclick=\\"submitReplaceAppFile('" + esc(id) + "')\\">Upload &amp; Replace File</button>"
    + "<p id='repAppMsg' class='msg'></p>");
}

async function submitReplaceAppFile(id){
  const file = $("repAppFile")?.files?.[0];
  const msg = $("repAppMsg");
  if(!file){ msg.textContent = "Select a replacement file."; return; }
  msg.textContent = "Uploading replacement...";
  const form = new FormData();
  form.append("id", id);
  form.append("file", file, file.name);
  const r = await fetch("/api/admin/apps/replace", {
    method: "POST",
    headers: { "Authorization": "Bearer " + token },
    body: form
  });
  const d = await r.json();
  if(!r.ok || !d.ok){ msg.textContent = d.error || "Replace failed"; return; }
  closeRecordModal();
  showToast("File replaced successfully");
  renderAdminPage();
}

async function previewAppFileModal(id, title, mime, fileName, isAdminMode){
  const dlUrl = "/api/apps/download?releaseId=" + encodeURIComponent(id);
  const m = String(mime || "").toLowerCase();
  const inlineUrl = dlUrl + "&inline=1" + (isAdminMode && token ? ("&token=" + encodeURIComponent(token)) : "");
  let body = "";
  if(m.indexOf("image/") === 0){
    body = "<img src='" + inlineUrl + "' style='max-width:100%;max-height:70vh;border-radius:8px;display:block;margin:auto'>";
  }else if(m.indexOf("video/") === 0){
    body = "<video controls style='width:100%;max-height:70vh;border-radius:8px' src='" + inlineUrl + "'></video>";
  }else if(m === "application/pdf"){
    body = "<iframe style='width:100%;height:70vh;border:0;border-radius:8px;background:#fff' src='" + inlineUrl + "'></iframe>";
  }else if(m.indexOf("text/") === 0 || m === "application/json"){
    try{
      const resp = await fetch(inlineUrl, isAdminMode && token ? { headers: { "Authorization": "Bearer " + token } } : {});
      const txt = await resp.text();
      body = "<pre style='max-height:65vh;overflow:auto'>" + esc(txt.slice(0, 20000)) + "</pre>";
    }catch{ body = "<p class='muted'>Preview failed; use Download.</p>"; }
  }else{
    body = "<p class='muted'>Inline preview not available for " + esc(fileName) + ". Use Download below.</p>";
  }
  openRecordModal("File Preview: " + title, body + "<div style='margin-top:10px'><a class='btn green' href='" + dlUrl + "' download='" + esc(fileName) + "'>Download File</a></div>");
}

async function appReleaseAction(id, action, downloadEnabled){
  await request("/admin/apps/action", "POST", { id: id, action: action, downloadEnabled: downloadEnabled });
  showToast("Application file updated"); renderAdminPage();
}

async function renderCustomersPage(target){
  const q = buildListQuery();
  const d = await request("/admin/customers?" + q.toString());
  const itemsHtml = (d.customers || []).map(function(c){
    return "<div class='item'>"
      + "<div class='item-top'><div><b>" + esc(c.customerName || c.deviceId) + "</b></div>"
      + "<div class='muted'>Last Seen: " + esc((c.lastSeen || "").slice(0,19).replace("T"," ")) + "</div></div>"
      + "<div class='muted' style='margin-top:5px'>Primary Device ID: <b>" + esc(c.deviceId) + "</b> | Orders: <b>" + (c.orderCount || 0) + "</b> | Keys: <b>" + (c.keyCount || 0) + "</b> | Paid Total: <b>₹" + (c.totalSpent || 0) + "</b></div>"
      + "</div>";
  }).join("") || "<div class='item muted'>No customers found.</div>";
  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Customer Management", "customers", "Inspect registered customers, total orders, and activation keys.") + renderFilterBar([])
    + "<div class='vlist'>" + itemsHtml + "</div>"
    + renderPager(d.pagination) + "</div>";
}

async function renderDevicesPage(target){
  const q = buildListQuery();
  const d = await request("/admin/devices?" + q.toString());
  const itemsHtml = (d.devices || []).map(function(x){
    return "<div class='item'>"
      + "<div class='item-top'><div><b>" + esc(x.device_id) + "</b> (" + esc((x.device_name + " " + x.device_model).trim() || "-") + ")</div>"
      + "<div class='muted'>Last Seen: " + esc((x.last_seen || "").slice(0,19).replace("T"," ")) + "</div></div>"
      + "<div class='muted' style='margin-top:5px'>Activation Key: <b>" + esc(x.key_hint || "-") + "</b> | OS: " + esc(x.os_version || "-") + "</div>"
      + "</div>";
  }).join("") || "<div class='item muted'>No connected devices.</div>";
  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Device Management", "customers", "Monitor bound Android devices and last seen records.") + renderFilterBar([])
    + "<div class='vlist'>" + itemsHtml + "</div>"
    + renderPager(d.pagination) + "</div>";
}

let adminSubTab = "accounts";
let adminBalFilter = "ALL";
let adminAppFilter = "ALL";
let adminAppSearch = "";

function fmtWalletTypeLabel(t){
  const m = {
    add: "Manual Admin Credit",
    deduct: "Manual Admin Deduction",
    reset: "Wallet Reset",
    balance_request_approved: "Balance Request Approved",
    topup: "Balance Request Approved",
    purchase: "Key Purchase",
    upgrade: "Key Upgrade",
    reset_key: "Key Reset"
  };
  return m[String(t || "").toLowerCase()] || String(t || "TRANSACTION");
}

async function renderSubadminsPage(target){
  const loadErrors = [];
  function safeFetch(path, fallback, label){
    return request(path).catch(function(err){
      loadErrors.push(label + ": " + (err && err.message ? err.message : "Failed to load"));
      return fallback;
    });
  }
  const [subsRes, appsRes, balReqRes, wtxRes, loginsRes, groupRes, domRes, keysRes, ovRes, payCfgRes] = await Promise.all([
    safeFetch("/admin/subadmins", { subadmins: [] }, "Subadmins"),
    safeFetch("/admin/subadmins/applications?status=" + encodeURIComponent(adminAppFilter) + "&q=" + encodeURIComponent(adminAppSearch), { applications: [], summary: {} }, "Applications"),
    safeFetch("/admin/subadmins/balance-requests?status=" + encodeURIComponent(adminBalFilter), { balanceRequests: [] }, "Balance Requests"),
    safeFetch("/admin/wallet/transactions", { transactions: [] }, "Wallet Transactions"),
    safeFetch("/admin/subadmins/login-history", { loginHistory: [] }, "Login History"),
    safeFetch("/admin/settings/whatsapp-group", { whatsappGroupUrl: "" }, "WhatsApp Group"),
    safeFetch("/admin/settings/server-domain", { serverDomain: "", buyPageUrl: "" }, "Server Domain"),
    safeFetch("/admin/subadmins/keys", { keys: [] }, "Subadmin Keys"),
    safeFetch("/admin/subadmins/pricing-overrides", { overrides: [] }, "Pricing Overrides"),
    safeFetch("/admin/payments/settings", { ownerUpiId: publicPortalCfg.upiId || "", upiConfigured: false }, "Payment Settings")
  ]);

  const subs = subsRes.subadmins || [];
  cachedSubs = subs;
  const apps = appsRes.applications || [];
  const appsSum = appsRes.summary || {};
  const balReqs = balReqRes.balanceRequests || [];
  const wtx = wtxRes.transactions || [];
  const logins = loginsRes.loginHistory || [];
  const keys = keysRes.keys || [];
  const overrides = ovRes.overrides || [];
  const groupUrl = groupRes.whatsappGroupUrl || "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2";
  const serverDomain = domRes.serverDomain || "https://ultra-loader.ultraloader.workers.dev";
  const buyPageUrl = domRes.buyPageUrl || serverDomain;
  const ownerUpiId = payCfgRes.ownerUpiId || domRes.ownerUpiId || publicPortalCfg.upiId || "Not Configured";

  const errorBannerHtml = loadErrors.length
    ? "<div class='item' style='border-left:4px solid var(--danger);background:#2b1118;margin-bottom:10px'><span class='badge badge-err'>API ERROR</span> " + esc(loadErrors.join(" | ")) + "</div>"
    : "";

  const subtabs = [
    ["accounts", "1. All Subadmins (" + subs.length + ")"],
    ["apps", "2. Pending &amp; Apps (" + (appsSum.pending !== undefined ? appsSum.pending : apps.length) + ")"],
    ["create", "3. Create Subadmin"],
    ["bal_reqs", "4. Balance Requests (" + balReqs.length + ")"],
    ["wallet_tx", "5. Wallet Transactions"],
    ["keys", "6. Generated Keys (" + keys.length + ")"],
    ["pricing", "7. Pricing Overrides (" + overrides.length + ")"],
    ["whatsapp", "8. WhatsApp Group Link"],
    ["domain", "9. Server Domain Settings"],
    ["logins", "10. Login History"]
  ];

  const subtabHtml = "<div class='subtab-bar'>" + subtabs.map(function(st){
    return "<button type='button' class='subtab-btn" + (adminSubTab === st[0] ? " active" : "") + "' onclick=\\"adminSubTab='" + st[0] + "';renderAdminPage()\\">" + st[1] + "</button>";
  }).join("") + "</div>";

  let contentHtml = "";

  if(adminSubTab === "accounts" || !subtabs.some(function(st){ return st[0] === adminSubTab; })){
    contentHtml = "<h3>All Sub Admin Accounts</h3>"
      + (subs.map(function(s){
          const sid = esc(s.id);
          const uname = esc(s.username);
          const statusLabel = s.account_status || (s.active ? "ACTIVE" : "SUSPENDED");
          const isSuspended = !s.active || statusLabel === "SUSPENDED";
          return "<div class='item'>"
            + "<div class='item-top'>"
            + "<div class='item-title'><b>" + uname + "</b> " + (s.first_name ? "(" + esc(s.first_name + " " + (s.last_name || "")) + ") " : "") + badgeFor(statusLabel) + " " + badgeFor(s.approval_status || "APPROVED") + "</div>"
            + "<div>Balance: <b style='color:var(--green2)'>₹" + Number(s.balance || 0) + "</b></div>"
            + "</div>"
            + "<div class='muted' style='margin-top:4px'>ID: " + sid + (s.mobile_number ? " | Mobile: " + esc((s.mobile_country_code || "") + " " + s.mobile_number) : "") + " | Keys: <b>" + (s.total_keys || 0) + "</b> (" + (s.active_keys || 0) + " active)</div>"
            + "<div class='item-actions'>"
            + "<button type='button' class='green' onclick=\\"openSubWalletModal('" + sid + "','" + uname + "','add')\\">+ Balance</button>"
            + "<button type='button' class='secondary' onclick=\\"openSubWalletModal('" + sid + "','" + uname + "','deduct')\\">- Deduct</button>"
            + "<button type='button' class='secondary' onclick=\\"openSubResetPasswordModal('" + sid + "','" + uname + "')\\">Reset Password</button>"
            + "<button type='button' class='secondary' onclick=\\"openSubPricingModal('" + sid + "','" + uname + "')\\">Custom Pricing</button>"
            + "<button type='button' class='" + (isSuspended ? "green" : "warn") + "' onclick=\\"suspendSub('" + sid + "'," + (!isSuspended) + ")\\">" + (isSuspended ? "Reactivate" : "Suspend") + "</button>"
            + "<button type='button' class='danger' onclick=\\"delSub('" + sid + "','" + uname + "')\\">Delete</button>"
            + "</div></div>";
        }).join("") || "<div class='item muted'>No subadmin accounts created yet.</div>");
  }else if(adminSubTab === "apps"){
    contentHtml = "<h3>Sub Admin Registration Applications</h3>"
      + "<div class='kpi-grid' style='margin-bottom:10px'>"
      + "<div class='kpi'><div class='lbl'>Total Apps</div><div class='val'>" + (appsSum.total !== undefined ? appsSum.total : apps.length) + "</div></div>"
      + "<div class='kpi'><div class='lbl'>Pending Review</div><div class='val' style='color:#ffd073'>" + (appsSum.pending || 0) + "</div></div>"
      + "<div class='kpi'><div class='lbl'>Approved</div><div class='val' style='color:var(--green2)'>" + (appsSum.approved || 0) + "</div></div>"
      + "<div class='kpi'><div class='lbl'>Rejected</div><div class='val' style='color:#ff9aa9'>" + (appsSum.rejected || 0) + "</div></div>"
      + "</div>"
      + "<div class='toolbar'>"
      + "<input id='adminAppSearchInp' value='" + esc(adminAppSearch) + "' placeholder='Search app ID, username, name, phone, country...' onkeydown=\\"if(event.keyCode===13){adminAppSearch=this.value.trim();renderAdminPage();}\\">"
      + "<select onchange=\\"adminAppFilter=this.value;renderAdminPage()\\">"
      + ["ALL","PENDING","APPROVED","REJECTED"].map(function(v){
          return "<option value='" + v + "'" + (adminAppFilter === v ? " selected" : "") + ">" + v + "</option>";
        }).join("")
      + "</select>"
      + "<button type='button' onclick=\\"adminAppSearch=($('adminAppSearchInp')?.value||'').trim();renderAdminPage()\\">Filter</button>"
      + "<button type='button' class='secondary' onclick=\\"adminAppFilter='ALL';adminAppSearch='';renderAdminPage()\\">Clear</button>"
      + "</div>"
      + (apps.map(function(a){
          const aid = esc(a.appId || a.id);
          const isOpen = ["PENDING","APPLICANT_CONFIRMED","UNDER_REVIEW"].indexOf(a.applicationStatus) >= 0;
          return "<div class='item'>"
            + "<div class='item-top'>"
            + "<div class='item-title'><b>@" + esc(a.username) + "</b> (" + esc((a.firstName + " " + a.lastName).trim()) + ") &mdash; <span class='badge'>" + aid + "</span> " + badgeFor(a.applicationStatus) + "</div>"
            + "<div class='muted'>" + esc((a.registrationDate || a.createdAt || "").slice(0,19).replace("T"," ")) + "</div>"
            + "</div>"
            + "<div class='muted' style='margin-top:4px'>Mobile: <b>" + esc(a.mobileNumber || "-") + "</b> (" + esc(a.mobileVerificationStatus) + ") | WhatsApp: <b>" + esc(a.whatsappNumber || "-") + "</b> (" + esc(a.whatsappVerificationStatus) + ")</div>"
            + "<div class='muted' style='margin-top:4px'>Country: " + esc(a.country || "-") + (a.location ? " (" + esc(a.location) + ")" : "") + " | DOB: " + esc(a.dateOfBirth || "-") + " | Applicant Confirmation: <b>" + esc(a.applicantSubmissionStatus || "PENDING") + "</b></div>"
            + (a.rejectionReason ? "<div style='margin-top:4px;color:#ff9aa9'><b>Rejection Reason:</b> " + esc(a.rejectionReason) + "</div>" : "")
            + (a.adminNote ? "<div style='margin-top:4px;color:var(--accent)'><b>Admin Note:</b> " + esc(a.adminNote) + "</div>" : "")
            + "<div class='item-actions' style='margin-top:8px'>"
            + "<button type='button' onclick=\\"openSubAppDetailModal('" + aid + "')\\">View Details</button>"
            + "<button type='button' class='secondary' onclick=\\"downloadAdminAppPdf('" + aid + "')\\">Download PDF</button>"
            + (isOpen
                ? "<button type='button' class='green' onclick=\\"reviewSubApp('" + aid + "','APPROVE')\\">Approve</button>"
                  + "<button type='button' class='danger' onclick=\\"reviewSubApp('" + aid + "','REJECT')\\">Reject</button>"
                : "")
            + "</div></div>";
        }).join("") || "<div class='item muted'>No Sub Admin registration applications found.</div>");
  }else if(adminSubTab === "bal_reqs"){
    contentHtml = "<h3>SUB ADMIN BALANCE REQUESTS (UPI: " + esc(ownerUpiId) + ")</h3>"
      + "<div class='toolbar'>"
      + "<select onchange=\\"adminBalFilter=this.value;renderAdminPage()\\">"
      + ["ALL","PENDING","UNDER_REVIEW","APPROVED","REJECTED"].map(function(v){
          return "<option value='" + v + "'" + (adminBalFilter === v ? " selected" : "") + ">" + v + "</option>";
        }).join("")
      + "</select></div>"
      + (balReqs.map(function(r){
          const rid = esc(r.id);
          const isOpen = ["PENDING","PENDING_REVIEW","UNDER_REVIEW"].indexOf(r.status) >= 0;
          const dupRefs = (r.matchedScreenshotRefs && r.matchedScreenshotRefs.length)
            ? r.matchedScreenshotRefs
            : String(r.duplicate_screenshot_refs || "").split(",").map(function(x){ return x.trim(); }).filter(Boolean);
          const hasDupWarn = Number(r.duplicate_screenshot_warning) === 1 || !!r.duplicateScreenshotWarning || dupRefs.length > 0;
          return "<div class='item'>"
            + "<div class='item-top'>"
            + "<div><b>@" + esc(r.username) + "</b> &mdash; <span class='badge'>" + rid + "</span> Amount: <b style='color:var(--green2)'>₹" + Number(r.amount || 0) + "</b> " + badgeFor(r.status)
            + (hasDupWarn ? " <span class='badge badge-err'>DUPLICATE IMAGE WARNING</span>" : "") + "</div>"
            + "<div class='muted'>" + esc((r.created_at || "").slice(0,19).replace("T"," ")) + "</div>"
            + "</div>"
            + "<div class='muted' style='margin-top:4px'>Method: <b>" + esc(r.payment_method) + "</b> | UTR / Ref: <b>" + esc(r.utr_ref || "None") + "</b> | Receiver: " + esc(r.recipient_upi) + " | Current Wallet: ₹" + Number(r.current_balance || 0) + "</div>"
            + (hasDupWarn ? "<div class='msg' style='margin-top:4px;color:#ffd073'><b>Repeated Image Warning:</b> Identical screenshot SHA-256 matched: " + esc(dupRefs.join(", ") || "previous upload") + "</div>" : "")
            + (r.admin_note ? "<div class='muted' style='margin-top:4px'>Admin Note: " + esc(r.admin_note) + "</div>" : "")
            + "<div class='item-actions' style='margin-top:8px'>"
            + (r.screenshot_id ? "<button type='button' class='secondary' onclick=\\"viewScreenshotModal('" + esc(r.screenshot_id) + "','" + rid + "')\\">View Screenshot</button>" : "")
            + (isOpen
                ? "<button type='button' class='warn' onclick=\\"reviewBalReq('" + rid + "','UNDER_REVIEW')\\">Under Review</button>"
                  + "<button type='button' class='green' onclick=\\"reviewBalReq('" + rid + "','APPROVE')\\">Approve &amp; Credit ₹" + Number(r.amount || 0) + "</button>"
                  + "<button type='button' class='danger' onclick=\\"reviewBalReq('" + rid + "','REJECT')\\">Reject</button>"
                : "")
            + "</div></div>";
        }).join("") || "<div class='item muted'>No balance top-up requests found.</div>");
  }else if(adminSubTab === "wallet_tx"){
    const subOpts = subs.map(function(s){
      return "<option value='" + esc(s.id) + "'>" + esc(s.username) + " (₹" + Number(s.balance || 0) + ")</option>";
    }).join("");
    contentHtml = "<h3>Manual Balance Add &amp; Wallet Transaction History</h3>"
      + "<div class='item' style='margin-bottom:14px'>"
      + "<h4 style='margin-top:0'>Direct Manual Balance Credit</h4>"
      + "<div class='grid'>"
      + "<select id='manBalSub'>" + (subOpts || "<option value=''>No subadmins</option>") + "</select>"
      + "<input id='manBalAmt' type='number' min='1' placeholder='Amount (₹)'>"
      + "<input id='manBalNote' placeholder='Reason / Reference Note'>"
      + "</div>"
      + "<button type='button' class='green' onclick='submitManualAdminBalance()'>Confirm Add Balance</button>"
      + "<p id='manBalMsg' class='msg'></p></div>"
      + (wtx.map(function(t){
          return "<div class='item'>"
            + "<div class='item-top'><div><b>" + esc(t.username || t.username_snapshot || t.subadmin_id) + "</b> &mdash; <span class='badge'>" + esc(fmtWalletTypeLabel(t.type)) + "</span> <b>₹" + Number(t.amount || 0) + "</b></div>"
            + "<div class='muted'>" + esc((t.created_at || "").slice(0,19).replace("T"," ")) + "</div></div>"
            + "<div class='muted' style='margin-top:4px'>Balance: ₹" + Number(t.balance_before || 0) + " &rarr; ₹" + Number(t.balance_after || 0) + (t.actor_id ? " | Actor: " + esc(t.actor_id) : "") + (t.note ? " | " + esc(t.note) : "") + "</div>"
            + "</div>";
        }).join("") || "<div class='item muted'>No wallet transactions recorded.</div>");
  }else if(adminSubTab === "keys"){
    contentHtml = "<h3>Sub Admin Generated Keys</h3>"
      + (keys.map(function(k){
          return "<div class='item'>"
            + "<div class='item-top'><div><b>" + esc(k.key_hint) + "</b> " + badgeFor(k.status) + "</div>"
            + "<div class='muted'>Owner: <b>@" + esc(k.owner_username) + "</b></div></div>"
            + "<div class='muted' style='margin-top:4px'>Plan: " + esc(k.plan_name || "-") + " | Paid: ₹" + Number(k.paid_amount || 0) + " | Devices: " + (k.device_count || 0) + "/" + (k.max_devices || 1) + " | Expires: " + esc((k.expires_at || "").slice(0,19).replace("T"," ")) + "</div>"
            + "</div>";
        }).join("") || "<div class='item muted'>No subadmin-generated activation keys found.</div>");
  }else if(adminSubTab === "pricing"){
    contentHtml = "<h3>Sub Admin Pricing Overrides</h3>"
      + (overrides.map(function(o){
          return "<div class='item'>"
            + "<div class='item-top'><div><b>@" + esc(o.subadmin_username || o.subadmin_id) + "</b> &mdash; " + esc(o.plan_name || o.plan_id) + "</div>"
            + "<div>Custom: <b style='color:var(--green2)'>₹" + Number(o.price || 0) + "</b> <span class='muted'>(Default ₹" + Number(o.default_price || 0) + ")</span></div></div>"
            + "<div class='muted' style='margin-top:4px'>Status: " + (o.active ? "Enabled" : "Disabled") + " | Updated: " + esc((o.updated_at || "").slice(0,19).replace("T"," ")) + "</div>"
            + "</div>";
        }).join("") || "<div class='item muted'>No custom pricing overrides configured yet. Use 'Custom Pricing' in the All Subadmins tab to set one.</div>");
  }else if(adminSubTab === "whatsapp"){
    contentHtml = "<h3>WhatsApp Group Invite Link Configuration</h3>"
      + "<p class='muted'>Configure the official WhatsApp group invite URL for customer support and Sub Admin communication.</p>"
      + "<label>Sub Admin WhatsApp Group Invite URL</label>"
      + "<input id='adminWaGroupUrl' value='" + esc(groupUrl) + "' placeholder='https://chat.whatsapp.com/...'>"
      + "<button type='button' class='green' onclick='saveAdminWaGroup()'>Save WhatsApp Group Link</button>"
      + "<a class='btn secondary' href='" + esc(groupUrl) + "' target='_blank' rel='noopener'>Test Link</a>"
      + "<p id='adminWaMsg' class='msg'></p>";
  }else if(adminSubTab === "domain"){
    contentHtml = "<h3>Server Domain Settings</h3>"
      + "<p class='muted'>Manage the active server domain and customer Buy Activation Key URL stored in D1 settings.</p>"
      + "<label>Server Domain (https://...)</label>"
      + "<input id='adminServerDomain' value='" + esc(serverDomain) + "' placeholder='https://ultra-loader.ultraloader.workers.dev'>"
      + "<label>Customer Buy Activation Key URL</label>"
      + "<input id='adminBuyPageUrl' value='" + esc(buyPageUrl) + "' placeholder='https://ultra-loader.ultraloader.workers.dev'>"
      + "<div class='item' style='margin:10px 0;border-left:3px solid var(--accent)'>"
      + "<b>Receiver UPI ID:</b> <span style='color:var(--green2)'>" + esc(ownerUpiId) + "</span><br>"
      + "<span class='muted'>UPI ID updates are now managed centrally inside Payment Management &rarr; Payment Settings.</span><br>"
      + "<button type='button' class='secondary' style='margin-top:6px' onclick=\\"openAdminPage('pay_settings')\\">Manage UPI ID in Payment Management</button>"
      + "</div>"
      + "<button type='button' class='green' onclick='saveServerDomainSettings()'>Save Server Domain Settings</button>"
      + "<p id='adminDomainMsg' class='msg'></p>";
  }else if(adminSubTab === "logins"){
    contentHtml = "<h3>Sub Admin Login History</h3>"
      + (logins.map(function(l){
          return "<div class='item'>"
            + "<div class='item-top'><div><b>@" + esc(l.username) + "</b> " + badgeFor(l.status) + "</div>"
            + "<div class='muted'>" + esc((l.created_at || "").slice(0,19).replace("T"," ")) + "</div></div>"
            + "<div class='muted' style='margin-top:4px'>IP: " + esc(l.ip_address || "Unknown") + " | UA: " + esc(l.user_agent || "") + "</div>"
            + "</div>";
        }).join("") || "<div class='item muted'>No login history recorded yet.</div>");
  }else if(adminSubTab === "create"){
    contentHtml = "<h3>Create Sub Admin Manually (Auto-Approved)</h3>"
      + "<div class='grid'>"
      + "<input id='newuser' placeholder='Subadmin username'>"
      + "<input id='newpass' type='password' placeholder='Password (8+ chars)'>"
      + "</div>"
      + "<button type='button' class='green' onclick='createSub()'>Create Subadmin Account</button>"
      + "<p id='submsg' class='msg'></p>";
  }

  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Sub Admin Management", "subadmins", "Complete Sub Admin system: accounts, Sub Admin Forms submenu, balance top-up requests, wallet transactions, generated keys, WhatsApp group, server domain, and login history.")
    + errorBannerHtml
    + subtabHtml
    + contentHtml
    + "</div>";
}

let subFormFilterStatus = "ALL";
let subFormFilterType = "ALL";
let subFormSearch = "";
let subFormFilterSubadminId = "";

async function renderSubadminFormsPage(target){
  const params = new URLSearchParams();
  params.set("status", subFormFilterStatus);
  params.set("formType", subFormFilterType);
  if(subFormFilterSubadminId) params.set("subadminId", subFormFilterSubadminId);
  if(subFormSearch) params.set("q", subFormSearch);

  let d;
  try{
    d = await request("/admin/subadmins/forms?" + params.toString());
  }catch(err){
    target.innerHTML = "<div class='panel'>" + renderModuleHeader("Sub Admin Management", "subadmins", "Sub Admin Forms submenu")
      + "<div class='item' style='border-left:4px solid var(--danger);background:#2b1118'><span class='badge badge-err'>ERROR</span> " + esc(err.message || "Failed to load Sub Admin Forms") + "</div>"
      + "</div>";
    return;
  }

  const forms = d.forms || [];
  const sum = d.summary || {};

  const typeOpts = [
    ["ALL", "All Form Types"],
    ["REGISTRATION_FORM", "Registration Application"],
    ["BALANCE_REQUEST_FORM", "Balance Request Form"],
    ["SUPPORT_REQUEST", "Support Request"],
    ["KYC_VERIFICATION", "KYC / Verification"],
    ["PROFILE_UPDATE", "Profile Update"],
    ["CUSTOM_PRICING", "Custom Pricing Request"],
    ["KEY_LIMIT_INCREASE", "Key Limit Increase"],
    ["PAYMENT_DISPUTE", "Payment / UTR Dispute"],
    ["GENERAL_FORM", "General Form"]
  ].map(function(t){
    return "<option value='" + t[0] + "'" + (subFormFilterType === t[0] ? " selected" : "") + ">" + esc(t[1]) + "</option>";
  }).join("");

  const statusOpts = [
    ["ALL", "All Statuses"],
    ["PENDING", "Pending"],
    ["UNDER_REVIEW", "Under Review"],
    ["APPROVED", "Approved"],
    ["REJECTED", "Rejected"]
  ].map(function(s){
    return "<option value='" + s[0] + "'" + (subFormFilterStatus === s[0] ? " selected" : "") + ">" + esc(s[1]) + "</option>";
  }).join("");

  const itemsHtml = forms.map(function(f){
    const fid = esc(f.id);
    const stype = esc(f.sourceType || "FORM");
    const isOpen = ["PENDING","PENDING_REVIEW","APPLICANT_CONFIRMED","UNDER_REVIEW"].indexOf(f.status) >= 0;
    const attachBtn = f.hasAttachment
      ? "<button type='button' class='secondary' onclick=\\"viewSubadminFormAttachmentModal('" + fid + "','" + stype + "')\\">View Attachment (" + esc(f.attachmentType || "FILE") + ")</button>"
      : "";

    return "<div class='item'>"
      + "<div class='item-top'>"
      + "<div class='item-title'><b>@" + esc(f.username) + "</b> <span class='badge'>ID: " + esc(f.subadminId) + "</span> <span class='badge'>" + esc(f.formType) + "</span> " + badgeFor(f.status) + "</div>"
      + "<div class='muted'>" + esc((f.submittedAt || "").slice(0,19).replace("T"," ")) + " &bull; <b>" + fid + "</b></div>"
      + "</div>"
      + "<div style='margin-top:6px'><b>" + esc(f.subject) + "</b></div>"
      + "<div class='muted' style='margin-top:4px'>" + esc(f.detailsSummary || "-") + "</div>"
      + "<div class='muted' style='margin-top:4px'>Attachment: <b>" + (f.hasAttachment ? esc(f.attachmentName || f.attachmentType || "Attached") : "None") + "</b>"
      + (f.reviewedAt ? " | Reviewed: " + esc(f.reviewedAt.slice(0,19).replace("T"," ")) + " by " + esc(f.reviewedBy || "MAIN") : "")
      + "</div>"
      + (f.adminNote ? "<div style='margin-top:4px;color:var(--accent)'><b>Admin Note:</b> " + esc(f.adminNote) + "</div>" : "")
      + "<div class='item-actions' style='margin-top:8px'>"
      + "<button type='button' onclick=\\"openSubadminFormDetailModal('" + fid + "','" + stype + "')\\">View Details &amp; Status</button>"
      + attachBtn
      + "<button type='button' class='secondary' onclick=\\"viewSubadminFormHistory('" + esc(f.subadminId) + "','" + esc(f.username) + "')\\">View Previous Requests</button>"
      + "<button type='button' class='secondary' onclick=\\"reviewSubadminFormAction('" + fid + "','" + stype + "','ADD_NOTE')\\">Add Admin Note</button>"
      + (isOpen
          ? "<button type='button' class='green' onclick=\\"reviewSubadminFormAction('" + fid + "','" + stype + "','APPROVE')\\">Approve</button>"
            + "<button type='button' class='danger' onclick=\\"reviewSubadminFormAction('" + fid + "','" + stype + "','REJECT')\\">Reject</button>"
          : "")
      + "</div></div>";
  }).join("") || "<div class='item muted'>No sub-admin form requests found.</div>";

  target.innerHTML = "<div class='panel'>"
    + renderModuleHeader("Sub Admin Management", "subadmins", "Review all Sub Admin Forms, attached documents/screenshots, approval status timelines, admin notes, and previous requests.")
    + "<div class='kpi-grid' style='margin-bottom:10px'>"
    + "<div class='kpi'><div class='lbl'>Total Forms</div><div class='val'>" + (sum.total || 0) + "</div></div>"
    + "<div class='kpi'><div class='lbl'>Pending</div><div class='val' style='color:#ffd073'>" + (sum.pending || 0) + "</div></div>"
    + "<div class='kpi'><div class='lbl'>Under Review</div><div class='val'>" + (sum.underReview || 0) + "</div></div>"
    + "<div class='kpi'><div class='lbl'>Approved</div><div class='val' style='color:var(--green2)'>" + (sum.approved || 0) + "</div></div>"
    + "<div class='kpi'><div class='lbl'>Rejected</div><div class='val' style='color:#ff9aa9'>" + (sum.rejected || 0) + "</div></div>"
    + "</div>"
    + "<div class='toolbar'>"
    + "<input id='subFormSearchInp' value='" + esc(subFormSearch) + "' placeholder='Search username, Sub Admin ID, Form ID, subject, details...' onkeydown=\\"if(event.keyCode===13){subFormSearch=this.value.trim();renderAdminPage();}\\">"
    + "<select onchange=\\"subFormFilterType=this.value;renderAdminPage()\\">" + typeOpts + "</select>"
    + "<select onchange=\\"subFormFilterStatus=this.value;renderAdminPage()\\">" + statusOpts + "</select>"
    + "<button type='button' onclick=\\"subFormSearch=($('subFormSearchInp')?.value||'').trim();renderAdminPage()\\">Filter</button>"
    + "<button type='button' class='secondary' onclick=\\"subFormFilterStatus='ALL';subFormFilterType='ALL';subFormSearch='';subFormFilterSubadminId='';renderAdminPage()\\">Clear</button>"
    + "</div>"
    + (subFormFilterSubadminId ? "<div class='item' style='border-left:3px solid var(--accent)'>Showing requests for Sub Admin ID: <b>" + esc(subFormFilterSubadminId) + "</b> <button type='button' class='secondary' style='margin-left:8px' onclick=\\"subFormFilterSubadminId='';renderAdminPage()\\">Show All Subadmins</button></div>" : "")
    + "<div class='vlist'>" + itemsHtml + "</div>"
    + "</div>";
}

async function openSubadminFormDetailModal(id, sourceType){
  try{
    const d = await request("/admin/subadmins/forms/detail?id=" + encodeURIComponent(id) + "&sourceType=" + encodeURIComponent(sourceType || ""));
    const f = d.form;
    const prev = d.previousRequests || [];
    const isOpen = ["PENDING","PENDING_REVIEW","APPLICANT_CONFIRMED","UNDER_REVIEW"].indexOf(f.status) >= 0;

    let attHtml = "<div class='muted'>No attachment uploaded.</div>";
    if(f.hasAttachment){
      try{
        const attRes = await request("/admin/subadmins/forms/attachment?id=" + encodeURIComponent(f.id) + "&sourceType=" + encodeURIComponent(f.sourceType));
        const att = attRes.attachment;
        if(att && att.mimeType && att.mimeType.indexOf("image/") === 0){
          attHtml = "<div class='muted' style='margin-bottom:6px'>" + esc(att.fileName) + " (" + fmtBytes(att.byteSize) + ")</div>"
            + "<div class='shot-stage'><img src='" + att.dataUrl + "' alt='Form Attachment' style='max-width:100%;height:auto;border-radius:8px'></div>";
        }else if(att && att.dataUrl){
          attHtml = "<a class='btn secondary' href='" + att.dataUrl + "' download='" + esc(att.fileName || "attachment") + "'>Download " + esc(att.fileName || "Document") + " (" + fmtBytes(att.byteSize) + ")</a>";
        }
      }catch(e){
        attHtml = "<div class='msg'>Could not load attachment preview: " + esc(e.message) + "</div>";
      }
    }

    const timelineHtml = (f.statusHistory || []).map(function(h){
      return "<div class='item' style='padding:6px 9px'>" + badgeFor(h.status) + " <b>" + esc(h.actor || "SYSTEM") + "</b> &bull; " + esc((h.at || "").slice(0,19).replace("T"," ")) + "<div class='muted'>" + esc(h.note || "") + "</div></div>";
    }).join("") || "<div class='muted'>No status updates yet.</div>";

    const prevHtml = prev.map(function(p){
      return "<div class='item' style='padding:7px 10px'>"
        + "<div class='item-top'><div><b>" + esc(p.id) + "</b> <span class='badge'>" + esc(p.formType) + "</span> " + badgeFor(p.status) + "</div><div class='muted'>" + esc((p.submittedAt || "").slice(0,19).replace("T"," ")) + "</div></div>"
        + "<div class='muted' style='margin-top:3px'>" + esc(p.subject) + (p.adminNote ? " | Note: " + esc(p.adminNote) : "") + "</div>"
        + "</div>";
    }).join("") || "<div class='muted'>No previous requests from this sub-admin.</div>";

    openRecordModal("Sub Admin Form — " + f.id, ""
      + "<div class='item'>"
      + "<b>Sub Admin:</b> @" + esc(f.username) + " (ID: " + esc(f.subadminId) + ")" + (f.fullName ? " &mdash; " + esc(f.fullName) : "") + "<br>"
      + "<b>Form Type:</b> <span class='badge'>" + esc(f.formType) + "</span> | <b>Status:</b> " + badgeFor(f.status) + "<br>"
      + "<b>Submitted At:</b> " + esc(fmtUtcShort(f.submittedAt)) + "<br>"
      + "<b>Subject:</b> " + esc(f.subject) + "<br>"
      + "<b>Details:</b><div style='margin-top:4px;white-space:pre-wrap;background:#071220;padding:8px;border-radius:8px'>" + esc(f.detailsSummary || "-") + "</div>"
      + "</div>"
      + "<h4 style='margin:10px 0 6px'>Attached Document / Screenshot</h4>" + attHtml
      + "<div class='item' style='margin-top:10px'>"
      + "<label style='margin-top:0'>Admin Note</label>"
      + "<input id='modalSubFormNote' value='" + esc(f.adminNote || "") + "' placeholder='Add or update admin note...'>"
      + "<div style='display:flex;flex-wrap:wrap;gap:8px;margin-top:6px'>"
      + "<button type='button' class='secondary' onclick=\\"saveSubadminFormModalAction('" + esc(f.id) + "','" + esc(f.sourceType) + "','ADD_NOTE')\\">Save Admin Note</button>"
      + (isOpen
          ? "<button type='button' class='warn' onclick=\\"saveSubadminFormModalAction('" + esc(f.id) + "','" + esc(f.sourceType) + "','UNDER_REVIEW')\\">Mark Under Review</button>"
            + "<button type='button' class='green' onclick=\\"saveSubadminFormModalAction('" + esc(f.id) + "','" + esc(f.sourceType) + "','APPROVE')\\">Approve</button>"
            + "<button type='button' class='danger' onclick=\\"saveSubadminFormModalAction('" + esc(f.id) + "','" + esc(f.sourceType) + "','REJECT')\\">Reject</button>"
          : "")
      + "</div></div>"
      + "<h4 style='margin:10px 0 6px'>Approval Status Timeline</h4>" + timelineHtml
      + "<h4 style='margin:12px 0 6px'>Previous Requests by @" + esc(f.username) + " (" + prev.length + ")</h4>" + prevHtml);
  }catch(e){
    alert(e.message || "Could not load Sub Admin form details");
  }
}

async function viewSubadminFormAttachmentModal(id, sourceType){
  try{
    const d = await request("/admin/subadmins/forms/attachment?id=" + encodeURIComponent(id) + "&sourceType=" + encodeURIComponent(sourceType || "FORM"));
    const att = d.attachment;
    if(att.mimeType && att.mimeType.indexOf("image/") === 0){
      openRecordModal("Form Attachment — " + id, ""
        + "<div class='muted' style='margin-bottom:8px'>" + esc(att.fileName) + " | " + esc(att.mimeType) + " | " + fmtBytes(att.byteSize) + "</div>"
        + "<div class='shot-stage'><img src='" + att.dataUrl + "' alt='Attachment' style='max-width:100%;height:auto;border-radius:8px'></div>");
    }else{
      openRecordModal("Form Attachment — " + id, ""
        + "<div class='item'><b>File:</b> " + esc(att.fileName) + " (" + esc(att.mimeType) + ", " + fmtBytes(att.byteSize) + ")</div>"
        + "<a class='btn green' href='" + att.dataUrl + "' download='" + esc(att.fileName || "document") + "'>Download Attachment</a>");
    }
  }catch(e){
    alert(e.message || "Could not load attachment");
  }
}

async function saveSubadminFormModalAction(id, sourceType, action){
  const note = ($("modalSubFormNote")?.value || "").trim();
  if(action === "ADD_NOTE" && !note){ alert("Please enter an admin note first."); return; }
  try{
    const r = await request("/admin/subadmins/forms/review", "POST", { id: id, sourceType: sourceType, action: action, adminNote: note });
    showToast("Form request updated (" + (r.status || action) + ")");
    await openSubadminFormDetailModal(id, sourceType);
    renderAdminPage();
  }catch(e){
    alert(e.message || "Action failed");
  }
}

async function reviewSubadminFormAction(id, sourceType, action){
  const label = action === "ADD_NOTE" ? "Enter admin note:" : ("Enter optional admin note for " + action + ":");
  const inp = prompt(label, "");
  if(inp === null) return;
  if(action === "ADD_NOTE" && !inp.trim()){ alert("Admin note cannot be empty."); return; }
  try{
    const r = await request("/admin/subadmins/forms/review", "POST", { id: id, sourceType: sourceType, action: action, adminNote: inp.trim() });
    showToast(action === "ADD_NOTE" ? "Admin note saved" : ("Form request marked " + (r.status || action)));
    renderAdminPage();
  }catch(e){
    alert(e.message || "Action failed");
  }
}

function viewSubadminFormHistory(subadminId, username){
  subFormFilterSubadminId = subadminId || "";
  subFormFilterStatus = "ALL";
  subFormFilterType = "ALL";
  subFormSearch = "";
  showToast("Filtered forms for @" + (username || subadminId));
  openAdminPage("usr_subadmin_forms");
}

async function viewScreenshotModal(screenshotId, reqId){
  try{
    const d = await request("/admin/subadmins/balance-requests/screenshot?screenshotId=" + encodeURIComponent(screenshotId));
    const s = d.screenshot;
    const dupBanner = s.duplicateScreenshotWarning
      ? "<div class='item' style='border-left:4px solid var(--danger);background:#2b1118;margin-bottom:8px'>"
        + "<span class='badge badge-err'>DUPLICATE SCREENSHOT WARNING</span> "
        + "<b>Identical image file matched:</b> " + esc((s.matchedScreenshotRefs || []).join(", ") || "previous upload")
        + "</div>"
      : "";
    openRecordModal("Payment Screenshot — " + (reqId || s.requestId), ""
      + dupBanner
      + "<div class='muted' style='margin-bottom:8px'>Type: " + esc(s.mimeType) + " | Size: " + fmtBytes(s.byteSize) + " | " + s.width + "x" + s.height + " | SHA256: " + esc(String(s.sha256Hash || "").slice(0,16)) + "...</div>"
      + "<div class='shot-stage'><img src='" + s.dataUrl + "' alt='Payment Screenshot' style='max-width:100%;height:auto;border-radius:8px'></div>"
      + "<div class='muted' style='margin-top:8px'>Screenshot verification is manual only — confirm funds in your bank/UPI app before approving.</div>");
  }catch(e){
    alert(e.message || "Could not load screenshot");
  }
}

async function openSubAppDetailModal(appId){
  try{
    const d = await request("/admin/subadmins/applications/detail?id=" + encodeURIComponent(appId));
    const a = d.application;
    const isOpen = ["PENDING","APPLICANT_CONFIRMED","UNDER_REVIEW"].indexOf(a.applicationStatus) >= 0;
    openRecordModal("Sub Admin Application — " + (a.appId || appId), ""
      + "<div class='item'>"
      + "<b>Application ID:</b> " + esc(a.appId) + " | <b>Status:</b> " + badgeFor(a.applicationStatus) + "<br>"
      + "<b>Full Name:</b> " + esc((a.firstName + " " + a.lastName).trim()) + "<br>"
      + "<b>Requested Username:</b> @" + esc(a.username) + " (Subadmin ID: " + esc(a.subadminId) + ")<br>"
      + "<b>Mobile Number:</b> " + esc(a.mobileNumber) + " " + badgeFor(a.mobileVerificationStatus) + "<br>"
      + "<b>WhatsApp Number:</b> " + esc(a.whatsappNumber) + " " + badgeFor(a.whatsappVerificationStatus) + "<br>"
      + "<b>Date of Birth:</b> " + esc(a.dateOfBirth) + " | <b>Country:</b> " + esc(a.country) + (a.location ? " | <b>Location:</b> " + esc(a.location) : "") + "<br>"
      + "<b>Registered At:</b> " + esc(fmtUtcShort(a.registrationDate || a.createdAt)) + "<br>"
      + "<b>Applicant PDF Confirmation:</b> " + esc(a.applicantSubmissionStatus || "PENDING")
      + (a.rejectionReason ? "<br><b>Rejection Reason:</b> <span style='color:#ff9aa9'>" + esc(a.rejectionReason) + "</span>" : "")
      + (a.adminNote ? "<br><b>Admin Note:</b> <span style='color:var(--accent)'>" + esc(a.adminNote) + "</span>" : "")
      + "</div>"
      + "<div class='item-actions' style='margin-top:10px'>"
      + "<button type='button' class='secondary' onclick=\\"downloadAdminAppPdf('" + esc(a.appId) + "')\\">Download Official PDF</button>"
      + (isOpen
          ? "<button type='button' class='green' onclick=\\"reviewSubApp('" + esc(a.appId) + "','APPROVE',true)\\">Approve Application</button>"
            + "<button type='button' class='danger' onclick=\\"reviewSubApp('" + esc(a.appId) + "','REJECT',true)\\">Reject Application</button>"
          : "")
      + "</div>");
  }catch(e){
    alert(e.message || "Could not load application details");
  }
}

async function downloadAdminAppPdf(appId){
  try{
    const r = await fetch("/api/admin/subadmins/applications/pdf?applicationId=" + encodeURIComponent(appId), {
      headers: { "Authorization": "Bearer " + token }
    });
    if(!r.ok){
      const errData = await r.json().catch(function(){ return {}; });
      throw Error(errData.error || "Failed to download PDF");
    }
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = appId + "_application.pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function(){ URL.revokeObjectURL(url); }, 4000);
    showToast("Application PDF downloaded");
  }catch(e){
    alert(e.message || "Could not download PDF");
  }
}

async function reviewSubApp(applicationId, action, fromModal){
  const label = action === "REJECT" ? "Enter rejection reason (optional):" : "Enter optional approval note:";
  const inp = prompt(label, "");
  if(inp === null) return;
  try{
    const payload = { applicationId: applicationId, action: action, adminNote: inp.trim() };
    if(action === "REJECT") payload.rejectionReason = inp.trim() || "Rejected by Main Admin";
    const r = await request("/admin/subadmins/applications/review", "POST", payload);
    if(!r.ok) throw Error(r.error || "Review failed");
    if(fromModal) closeRecordModal();
    showToast("Application " + (r.status || action));
    renderAdminPage();
  }catch(e){
    alert(e.message || "Review failed");
  }
}

async function suspendSub(subadminId, suspend){
  try{
    const r = await request("/admin/subadmins/suspend", "POST", { subadminId: subadminId, suspend: !!suspend });
    if(!r.ok) throw Error(r.error || "Update failed");
    showToast(suspend ? "Sub Admin suspended" : "Sub Admin reactivated");
    renderAdminPage();
  }catch(e){
    alert(e.message);
  }
}

async function reviewBalReq(requestId, action){
  let adminNote = "";
  if(action === "REJECT" || action === "APPROVE" || action === "UNDER_REVIEW"){
    const inp = prompt("Enter note for " + action + " (optional):", "");
    if(inp === null) return;
    adminNote = inp;
  }
  try{
    const r = await request("/admin/subadmins/balance-requests/review", "POST", { requestId: requestId, action: action, adminNote: adminNote });
    if(!r.ok) throw Error(r.error || "Action failed");
    showToast(action === "APPROVE" ? ("Approved! Credited ₹" + r.creditedAmount + " (New balance: ₹" + r.newBalance + ")") : ("Request marked " + r.status));
    renderAdminPage();
  }catch(e){
    alert(e.message);
  }
}

async function submitManualAdminBalance(){
  const msg = $("manBalMsg");
  const subadminId = $("manBalSub")?.value || "";
  const amount = Number($("manBalAmt")?.value);
  const note = ($("manBalNote")?.value || "").trim();
  if(!subadminId || !Number.isSafeInteger(amount) || amount < 1){
    if(msg) msg.textContent = "Select a Sub Admin and enter a valid positive amount.";
    return;
  }
  try{
    await request("/admin/subadmins/balance", "POST", { subadminId: subadminId, type: "add", amount: amount, note: note || "Manual Admin Balance Add", requestId: crypto.randomUUID() });
    showToast("Manual balance added successfully!");
    renderAdminPage();
  }catch(e){
    if(msg) msg.textContent = e.message;
  }
}

async function saveAdminWaGroup(){
  const msg = $("adminWaMsg");
  const whatsappGroupUrl = ($("adminWaGroupUrl")?.value || "").trim();
  if(!whatsappGroupUrl.startsWith("https://chat.whatsapp.com/")){
    if(msg) msg.textContent = "Valid https://chat.whatsapp.com/... invite link required";
    return;
  }
  try{
    const r = await request("/admin/settings/whatsapp-group", "POST", { whatsappGroupUrl: whatsappGroupUrl });
    if(!r.ok) throw Error(r.error || "Save failed");
    publicPortalCfg.whatsappGroupUrl = r.whatsappGroupUrl || whatsappGroupUrl;
    updateWaLinks(publicPortalCfg.whatsappGroupUrl);
    showToast("WhatsApp group link saved successfully!");
    if(msg) msg.textContent = "Saved.";
  }catch(e){
    if(msg) msg.textContent = e.message;
  }
}

async function saveServerDomainSettings(){
  const msg = $("adminDomainMsg");
  const serverDomain = ($("adminServerDomain")?.value || "").trim();
  const buyPageUrl = ($("adminBuyPageUrl")?.value || "").trim() || serverDomain;
  try{
    const r = await request("/admin/settings/server-domain", "POST", { serverDomain: serverDomain, buyPageUrl: buyPageUrl });
    if(!r.ok) throw Error(r.error || "Save failed");
    showToast("Server domain settings saved!");
    if(msg) msg.textContent = "Saved successfully.";
  }catch(e){
    if(msg) msg.textContent = e.message;
  }
}

async function createSub(){
  try{
    await request("/admin/subadmins", "POST", { username: $("newuser").value, password: $("newpass").value });
    showToast("Subadmin created");
    renderAdminPage();
  }catch(e){
    if($("submsg")) $("submsg").textContent = e.message;
  }
}

function openSubWalletModal(id, username, type){
  openRecordModal((type === "add" ? "Add Balance" : "Deduct Balance") + " — " + username, ""
    + "<label>Amount in INR (₹)</label><input id='subWalAmt' type='number' min='1' value='500'>"
    + "<label>Note (Optional)</label><input id='subWalNote' placeholder='Reason or reference'>"
    + "<button type='button' class='green' onclick=\\"submitSubWalletOp('" + esc(id) + "','" + esc(type) + "')\\">Confirm " + (type === "add" ? "Credit" : "Deduction") + "</button>"
    + "<p id='subWalMsg' class='msg'></p>");
}

async function submitSubWalletOp(id, type){
  try{
    const amt = Number($("subWalAmt")?.value);
    const note = ($("subWalNote")?.value || "").trim();
    if(!Number.isInteger(amt) || amt < 1) throw Error("Enter a valid positive integer USD amount");
    await request("/admin/subadmins/balance", "POST", { subadminId: id, type: type, amount: amt, note: note, requestId: crypto.randomUUID() });
    closeRecordModal();
    showToast("Subadmin balance updated");
    renderAdminPage();
  }catch(e){
    if($("subWalMsg")) $("subWalMsg").textContent = e.message;
  }
}

function openSubResetPasswordModal(id, username){
  openRecordModal("Reset Subadmin Password — " + username, ""
    + "<p class='muted'>Enter a new password for subadmin <b>" + esc(username) + "</b> (minimum 8 characters).</p>"
    + "<label>New Password</label><input id='subNewPwd' type='password' minlength='8' placeholder='At least 8 characters'>"
    + "<label>Confirm Password</label><input id='subNewPwdConfirm' type='password' minlength='8' placeholder='Repeat new password'>"
    + "<button type='button' class='green' onclick=\\"submitSubResetPassword('" + esc(id) + "')\\">Save New Password</button>"
    + "<p id='subPwdMsg' class='msg'></p>");
}

async function submitSubResetPassword(id){
  try{
    const p1 = $("subNewPwd")?.value || "";
    const p2 = $("subNewPwdConfirm")?.value || "";
    if(p1.length < 8) throw Error("New password must be at least 8 characters");
    if(p1 !== p2) throw Error("Passwords do not match");
    await request("/admin/subadmins/password", "POST", { subadminId: id, password: p1 });
    closeRecordModal();
    showToast("Subadmin password reset successfully");
  }catch(e){
    if($("subPwdMsg")) $("subPwdMsg").textContent = e.message;
  }
}

async function openSubPricingModal(id, username){
  const d = await request("/admin/pricing");
  const plans = (d.plans || []).filter(function(p){ return !p.deleted; });
  const opts = plans.map(function(p){
    return "<option value='" + esc(p.id) + "'>" + esc(p.name) + " (Default $" + p.price + ")</option>";
  }).join("");
  openRecordModal("Custom Subadmin Pricing — " + username, ""
    + "<p class='muted'>Override a package price for <b>" + esc(username) + "</b>, or remove an override to restore default pricing.</p>"
    + "<label>Select Package</label><select id='subPrPlan'>" + opts + "</select>"
    + "<label>Custom Price ($)</label><input id='subPrPrice' type='number' min='0' value='100'>"
    + "<label><input id='subPrAct' type='checkbox' checked> Plan Enabled for this Subadmin</label><br>"
    + "<div style='display:flex;flex-wrap:wrap;gap:8px'>"
    + "<button type='button' class='green' onclick=\\"submitSubPricing('" + esc(id) + "',false)\\">Save Custom Price</button>"
    + "<button type='button' class='warn' onclick=\\"submitSubPricing('" + esc(id) + "',true)\\">Remove Override</button>"
    + "</div><p id='subPrMsg' class='msg'></p>");
}

async function submitSubPricing(subId, remove){
  try{
    await request("/admin/pricing/subadmin", "POST", {
      subadminId: subId,
      planId: $("subPrPlan").value,
      price: Number($("subPrPrice").value),
      active: $("subPrAct").checked,
      remove: !!remove
    });
    closeRecordModal();
    showToast(remove ? "Pricing override removed" : "Custom subadmin price saved");
  }catch(e){
    if($("subPrMsg")) $("subPrMsg").textContent = e.message;
  }
}

async function toggleSubAct(id, active){
  await request("/admin/subadmins/status", "POST", { subadminId: id, active: active });
  showToast(active ? "Subadmin enabled" : "Subadmin disabled");
  renderAdminPage();
}

async function delSub(id, username){
  openRecordModal("Confirm Delete Subadmin", ""
    + "<p>Delete subadmin <b>" + esc(username || id) + "</b>? All activation keys owned by this subadmin will be revoked while financial history is preserved.</p>"
    + "<button type='button' class='danger' onclick=\\"confirmDelSub('" + esc(id) + "')\\">Confirm Delete Subadmin</button> "
    + "<button type='button' class='secondary' onclick='closeRecordModal()'>Cancel</button>");
}
async function confirmDelSub(id){
  await request("/admin/subadmins/delete", "POST", { subadminId: id });
  closeRecordModal();
  showToast("Subadmin deleted");
  renderAdminPage();
}

async function renderLogsPage(target, title){
  const q = buildListQuery();
  const d = await request("/admin/activity-logs?" + q.toString());
  const itemsHtml = (d.logs || []).map(function(l){
    return "<div class='item'>"
      + "<div class='item-top'><div><b>[" + esc(l.module) + "] " + esc(l.action) + "</b> &bull; Actor: " + esc(l.actor) + "</div>"
      + "<div class='muted'>" + esc((l.created_at || "").slice(0,19).replace("T"," ")) + "</div></div>"
      + "<div class='muted' style='margin-top:5px'>" + esc(l.summary) + "</div>"
      + "</div>";
  }).join("") || "<div class='item muted'>No activity logs yet.</div>";
  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Activity Logs & Deleted Records", "logs", title) + renderFilterBar([])
    + "<div class='vlist'>" + itemsHtml + "</div>"
    + renderPager(d.pagination) + "</div>";
}

async function renderDeletedRecordsPage(target){
  const q = buildListQuery();
  const d = await request("/admin/deleted-records?" + q.toString());
  const items = d.records || [];
  const itemsHtml = items.map(function(r){
    const tok = esc(r.entityType + ":" + r.id);
    return "<div class='item'>"
      + "<div class='item-top'>"
      + "<div class='item-title'><input type='checkbox' class='row-chk' data-id='" + tok + "' onchange='toggleRowSel(this.dataset.id,this.checked)'> <span class='badge'>" + esc(r.entityType) + "</span> <b>" + esc(r.label) + "</b></div>"
      + "<div class='muted'>Deleted: " + esc((r.deletedAt || "").slice(0,19).replace("T"," ")) + "</div>"
      + "</div>"
      + "<div class='muted' style='margin-top:5px'>" + esc(r.detail) + "</div>"
      + "<div class='item-actions'>"
      + "<button type='button' class='green' onclick=\\"restoreOneDeleted('" + esc(r.entityType) + "','" + esc(r.id) + "')\\">Restore</button>"
      + "<button type='button' class='danger' onclick=\\"confirmPermDelete('" + esc(r.entityType) + "',['" + esc(r.id) + "'])\\">Permanent Delete</button>"
      + "</div></div>";
  }).join("") || "<div class='item muted'>Trash is empty — no deleted records.</div>";
  target.innerHTML = "<div class='panel'>" + renderModuleHeader("Activity Logs & Deleted Records", "logs", "Deleted items stay hidden from active lists. Restore or permanently delete eligible records.")
    + renderFilterBar([["","All Types"],["KEYS","Activation Keys"],["PAYMENTS","Payment Orders"],["PACKAGES","Packages"],["APPS","App Releases"],["KEY_REQUESTS","Key Requests"]])
    + "<div class='vlist'>" + itemsHtml + "</div>"
    + renderPager(d.pagination) + "</div>";
}

async function restoreOneDeleted(entityType, id){
  await request("/admin/bulk", "POST", { entityType: entityType, action: "RESTORE", ids: [id] });
  showToast("Record restored"); renderAdminPage();
}

async function renderFlashPage(target){
  const f = await request("/admin/flash");
  target.innerHTML = "<div class='panel'>"
    + renderModuleHeader("Flash Message Management", "config", "Manage the in-app Flash Pop-up Notice and optional APK/ZIP release attachment.")
    + "<h3>Flash Pop-up Notice Manager</h3>"
    + "<label><input id='flActive' type='checkbox'" + (f.active ? " checked" : "") + "> Enable Flash Pop-up Notice</label>"
    + "<label>Notice Title</label><input id='flTitle' value='" + esc(f.title || "") + "' placeholder='Notice heading'>"
    + "<label>Notice Message</label><textarea id='flMsg' placeholder='Enter pop-up announcement message...'>" + esc(f.message || "") + "</textarea>"
    + "<label>Optional GitHub Release Attachment URL (.apk / .zip)</label><input id='flUrl' value='" + esc(f.fileUrl || "") + "' placeholder='https://github.com/.../releases/download/...'>"
    + "<label>Attachment File Name (Optional)</label><input id='flFileName' value='" + esc(f.fileName || "") + "' placeholder='Auto-detected from URL or upload'>"
    + (f.githubUploadConfigured
        ? "<div class='item' style='margin-top:10px'><label style='margin-top:0'>Upload .apk / .zip to GitHub Flash Release</label><input id='flUploadFile' type='file' accept='.apk,.zip'><button type='button' class='secondary' onclick='uploadFlashAttachment()'>Upload Attachment</button><span id='flUploadMsg' class='msg'></span></div>"
        : "")
    + "<div class='item-actions' style='margin-top:10px'>"
    + "<button type='button' class='green' onclick='saveFlashConfig()'>Save Flash Notice</button>"
    + "<button type='button' class='secondary' onclick='clearFlashAttachment()'>Clear Attachment</button>"
    + "</div>"
    + (f.updatedAt ? "<div class='muted' style='margin-top:6px'>Last updated: " + esc(fmtUtcShort(f.updatedAt)) + "</div>" : "")
    + "<p id='flSaveMsg' class='msg'></p></div>";
}

function clearFlashAttachment(){
  if($("flUrl")) $("flUrl").value = "";
  if($("flFileName")) $("flFileName").value = "";
}

async function uploadFlashAttachment(){
  const file = $("flUploadFile")?.files?.[0];
  const msg = $("flUploadMsg");
  if(!file){ if(msg) msg.textContent = " Select an .apk or .zip file first."; return; }
  if(msg) msg.textContent = " Uploading...";
  try{
    const form = new FormData();
    form.append("file", file, file.name);
    const r = await fetch("/api/admin/flash/upload", {
      method: "POST",
      headers: { "Authorization": "Bearer " + token },
      body: form
    });
    const d = await r.json();
    if(!r.ok || !d.ok) throw Error(d.error || "Upload failed");
    if($("flUrl")) $("flUrl").value = d.fileUrl || "";
    if($("flFileName")) $("flFileName").value = d.fileName || "";
    if(msg) msg.textContent = " Uploaded: " + (d.fileName || "");
    showToast("Flash attachment uploaded");
  }catch(e){
    if(msg) msg.textContent = " " + e.message;
  }
}

async function renderUpdatesPage(target){
  const u = await request("/admin/update");
  target.innerHTML = "<div class='panel'>"
    + renderModuleHeader("App Update Management", "config", "Configure In-App OTA Update metadata served to Android devices.")
    + "<h3>In-App OTA Update Configuration</h3>"
    + "<div class='grid'>"
    + "<div><label>Version Code</label><input id='updVerCode' type='number' min='1' value='" + esc(u.versionCode || 1) + "'></div>"
    + "<div><label>Version Name</label><input id='updVerName' value='" + esc(u.versionName || "1.0") + "'></div>"
    + "</div>"
    + "<label>Direct HTTPS GitHub Releases APK URL</label><input id='updUrl' value='" + esc(u.downloadUrl || "") + "' placeholder='https://github.com/.../releases/download/.../app.apk'>"
    + "<label>Update Message / Changelog</label><textarea id='updMsg'>" + esc(u.message || "") + "</textarea>"
    + "<label><input id='updForce' type='checkbox'" + (u.forceUpdate ? " checked" : "") + "> Force Update</label><br>"
    + "<button type='button' class='green' onclick='saveAppUpdateConfig()'>Save App Update Config</button>"
    + (u.updatedAt ? "<div class='muted' style='margin-top:6px'>Last updated: " + esc(fmtUtcShort(u.updatedAt)) + "</div>" : "")
    + "<p id='updSaveMsg' class='msg'></p></div>";
}

async function renderSystemSettingsPage(target){
  const s = await request("/admin/settings/system");
  const cfg = s.settings || {};
  const ai = s.aiVision || {};
  const supportedModels = Array.isArray(ai.supportedWorkersAiModels) && ai.supportedWorkersAiModels.length
    ? ai.supportedWorkersAiModels
    : ["@cf/moondream/moondream3.1-9B-A2B", "@cf/meta/llama-3.2-11b-vision-instruct"];
  const activeWorkersModel = cfg.workers_ai_vision_model || ai.configuredWorkersAiModel || ai.workersAiModel || "@cf/moondream/moondream3.1-9B-A2B";
  const modelOptions = supportedModels.map(function(m){
    const label = m === "@cf/moondream/moondream3.1-9B-A2B" ? (m + " (Default)") : m;
    return "<option value='" + esc(m) + "'" + (m === activeWorkersModel ? " selected" : "") + ">" + esc(label) + "</option>";
  }).join("");

  const workersBadge = ai.workersAiBound
    ? "<span class='badge badge-ok'>ACTIVE (PRIMARY / DEFAULT)</span>"
    : ai.geminiConfigured
      ? "<span class='badge badge-warn'>NOT BOUND (USING OPTIONAL GEMINI)</span>"
      : "<span class='badge badge-err'>NOT BOUND</span>";

  const geminiBadge = ai.geminiConfigured
    ? "<span class='badge badge-ok'>CONFIGURED (OPTIONAL)</span>"
    : "<span class='badge'>OPTIONAL / NOT CONFIGURED</span>";

  const workersNote = ai.workersAiBound
    ? ("Cloudflare Workers AI binding (env.AI) is active as the primary screenshot verifier using <code>" + esc(activeWorkersModel) + "</code>.")
    : "Attach Cloudflare Workers [ai] binding (<code>env.AI</code>) to activate primary automatic screenshot verification. While inactive or on failure, screenshots are saved and sent to Pending Manual Review.";

  const geminiNote = ai.geminiConfigured
    ? ("Optional fallback key detected (Model: <code>" + esc(ai.geminiModel || "gemini-2.5-flash") + "</code>). Workers AI remains primary.")
    : "Gemini API key is optional and not required when Cloudflare Workers AI is active.";

  target.innerHTML = ""
    + "<div class='panel'>" + renderModuleHeader("System Settings & App Config", "config", "Configure AI verification rules and global key pricing.")
    + "<div class='item' style='margin-bottom:12px;border-left:4px solid " + (ai.workersAiBound ? "var(--green)" : "var(--warn)") + "'>"
    + "<div style='display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px'>"
    + "<div><b>Primary AI Screenshot Provider:</b> Cloudflare Workers AI " + workersBadge + "</div>"
    + "<span class='badge'>Model: " + esc(activeWorkersModel) + "</span>"
    + "</div>"
    + "<div class='muted' style='margin-top:6px'>" + workersNote + "</div>"
    + "<div style='margin-top:8px;padding-top:8px;border-top:1px solid #20344f;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px'>"
    + "<div><b>Gemini Vision (Optional):</b> " + geminiBadge + "</div>"
    + "<span class='muted' style='font-size:12px'>" + geminiNote + "</span>"
    + "</div>"
    + "<div class='muted' style='margin-top:8px;font-size:12px'>Fail-safe policy: If Workers AI fails or is unavailable, submitted screenshots are saved and routed to <b>Pending Manual Review</b> (never auto-approved).</div>"
    + "</div>"
    + "<h3>AI Verification &amp; Key Pricing</h3>"
    + "<div class='grid'>"
    + "<div><label>AI Verification Confidence Threshold (%)</label><input id='setConf' type='number' min='40' max='99' value='" + esc(cfg.ai_confidence_threshold || 75) + "'></div>"
    + "<div><label>Payment Timestamp Tolerance (seconds)</label><input id='setTol' type='number' min='30' max='900' value='" + esc(cfg.payment_time_tolerance_sec || 120) + "'></div>"
    + "<div><label>Legacy Global Key Price</label><input id='setKeyPrice' type='number' min='0' value='" + esc(cfg.key_price || 200) + "'></div>"
    + "<div><label>Screenshot Retention Days</label><input id='setRetentionDays' type='number' min='1' max='3650' value='" + esc(cfg.screenshot_retention_days || 60) + "'></div>"
    + "<div><label>Workers AI Vision Model (Primary)</label><select id='setWorkersAiModel'>" + modelOptions + "</select></div>"
    + "</div>"
    + "<div class='btn-row' style='margin-top:10px'>"
    + "<button type='button' class='green' onclick='saveSystemSettings()'>Save System Settings</button>"
    + "<button id='testAiHealthBtn' type='button' class='secondary' onclick='checkWorkersAiModelCatalog()'>Test Workers AI Connection &amp; Model Health</button>"
    + "</div>"
    + "<p id='sysSetMsg' class='msg'></p>"
    + "<div id='aiHealthResult' class='item hidden' style='margin-top:10px'></div>"
    + "</div>";
}

async function saveSystemSettings(){
  const msgEl = $("sysSetMsg");
  if(msgEl) msgEl.textContent = "Saving settings...";
  try{
    const res = await request("/admin/settings/system", "POST", {
      aiConfidenceThreshold: Number($("setConf").value),
      paymentTimeToleranceSec: Number($("setTol").value),
      keyPrice: Number($("setKeyPrice").value),
      screenshotRetentionDays: Number($("setRetentionDays") ? $("setRetentionDays").value : 60),
      workersAiModel: $("setWorkersAiModel") ? $("setWorkersAiModel").value : "@cf/moondream/moondream3.1-9B-A2B"
    });
    showToast("System settings saved");
    const target = $("adminPageContent");
    if(target && currentAdminPage === "sys_settings"){
      await renderSystemSettingsPage(target);
    }
    if($("sysSetMsg")) $("sysSetMsg").textContent = "Saved successfully (Active Workers AI model: " + ((res.settings && res.settings.workers_ai_vision_model) || "@cf/moondream/moondream3.1-9B-A2B") + ", Screenshot Retention: " + ((res.settings && res.settings.screenshot_retention_days) || 60) + " days).";
  }catch(e){ if($("sysSetMsg")) $("sysSetMsg").textContent = e.message; }
}

async function checkWorkersAiModelCatalog(){
  const msgEl = $("sysSetMsg");
  const box = $("aiHealthResult");
  const btn = $("testAiHealthBtn");
  const selected = $("setWorkersAiModel") ? $("setWorkersAiModel").value : "@cf/moondream/moondream3.1-9B-A2B";
  if(btn) btn.disabled = true;
  if(msgEl) msgEl.textContent = "Running live Workers AI connection & model health test for " + selected + "...";
  if(box){
    box.classList.remove("hidden");
    box.style.borderLeft = "4px solid var(--accent)";
    box.innerHTML = "<div class='muted'>Testing Workers AI connection &amp; model <code>" + esc(selected) + "</code>...</div>";
  }
  try{
    const r = await fetch("/api/admin/settings/ai-check", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
      body: JSON.stringify({ workersAiModel: selected })
    });
    const res = await r.json().catch(function(){ return { ok: false, message: "Invalid server response" }; });
    const healthy = r.ok && res.ok;
    if(msgEl) msgEl.textContent = (res.message || (healthy ? "Model healthy." : "Health test failed.")) + (res.code ? " (" + res.code + ")" : "");
    if(box){
      box.classList.remove("hidden");
      box.style.borderLeft = "4px solid " + (healthy ? "var(--green)" : "var(--danger)");
      box.innerHTML = "<div style='display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px'>"
        + "<div><b>Workers AI Health Test:</b> " + (healthy ? "<span class='badge badge-ok'>HEALTHY</span>" : "<span class='badge badge-err'>FAILED</span>") + "</div>"
        + "<span class='badge'>" + esc(res.code || (healthy ? "OK" : "ERROR")) + "</span>"
        + "</div>"
        + "<div class='muted' style='margin-top:6px'>"
        + "<b>Provider:</b> " + esc(res.provider || "WORKERS_AI")
        + " | <b>Tested Model:</b> <code>" + esc(res.model || selected) + "</code>"
        + (res.latencyMs !== undefined && res.latencyMs !== null ? (" | <b>Latency:</b> " + esc(res.latencyMs) + " ms") : "")
        + "</div>"
        + "<div class='muted' style='margin-top:4px'><b>Result:</b> " + esc(res.message || "-") + "</div>"
        + (res.sampleResponse ? ("<div class='muted' style='margin-top:4px'><b>Model Response:</b> <code>" + esc(res.sampleResponse) + "</code></div>") : "")
        + "<div class='muted' style='margin-top:4px'><b>Gemini Fallback:</b> " + esc(res.geminiStatus || "OPTIONAL / NOT CONFIGURED") + (res.checkedAt ? (" | <b>Checked:</b> " + esc(fmtUtcShort(res.checkedAt))) : "") + "</div>";
    }
    showToast(healthy ? "Workers AI model verified" : "Workers AI health test failed");
  }catch(e){
    const errText = e.message || "Workers AI model check failed";
    if(msgEl) msgEl.textContent = errText;
    if(box){
      box.classList.remove("hidden");
      box.style.borderLeft = "4px solid var(--danger)";
      box.innerHTML = "<div><b>Workers AI Health Test:</b> <span class='badge badge-err'>FAILED</span></div><div class='muted' style='margin-top:4px'>" + esc(errText) + "</div>";
    }
  }finally{
    if(btn) btn.disabled = false;
  }
}

async function saveAppUpdateConfig(){
  try{
    await request("/admin/update", "POST", {
      versionCode: Number($("updVerCode").value),
      versionName: $("updVerName").value.trim(),
      downloadUrl: $("updUrl").value.trim(),
      message: $("updMsg").value.trim(),
      forceUpdate: $("updForce").checked
    });
    showToast("App update config saved");
    if($("updSaveMsg")) $("updSaveMsg").textContent = "Saved app update settings.";
  }catch(e){ if($("updSaveMsg")) $("updSaveMsg").textContent = e.message; }
}

async function saveFlashConfig(){
  try{
    await request("/admin/flash", "POST", {
      active: $("flActive").checked,
      title: $("flTitle").value.trim(),
      message: $("flMsg").value.trim(),
      fileUrl: ($("flUrl")?.value || "").trim(),
      fileName: ($("flFileName")?.value || "").trim()
    });
    showToast("Flash notice saved");
    if($("flSaveMsg")) $("flSaveMsg").textContent = "Saved flash notice.";
  }catch(e){ if($("flSaveMsg")) $("flSaveMsg").textContent = e.message; }
}

// ==========================================
// PUBLIC CONFIG & WHATSAPP LINK SYNC
// ==========================================
let publicPortalCfg = { upiId: "", upiConfigured: false, payeeName: "", upiVerificationStatus: "UNCONFIGURED", whatsappGroupUrl: "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2", whatsappOtpConfigured: false, countries: [] };

function updateWaLinks(url){
  const targetUrl = url || publicPortalCfg.whatsappGroupUrl || "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2";
  document.querySelectorAll("a[data-wa-group-link='1']").forEach(function(el){
    el.setAttribute("href", targetUrl);
  });
}

async function ensurePublicConfig(){
  try{
    const r = await fetch("/api/public/config", { cache: "no-store" });
    const d = await r.json();
    if(r.ok && d.ok){
      publicPortalCfg = d;
      renderPubUpiStatusUi();
      updateWaLinks(d.whatsappGroupUrl);
    }
  }catch{}
}

// ==========================================
// MAIN WEBSITE SUB ADMIN REGISTRATION (BLOCKED IN SUBADMIN DASHBOARD)
// ==========================================
let signupFlowState = { sessionId: "", mobileNumber: "", whatsappNumber: "", sameAsMobile: true, verified: false };

function buildDialOptions(selectedDial){
  const list = Array.isArray(publicPortalCfg.countries) && publicPortalCfg.countries.length
    ? publicPortalCfg.countries
    : [{ name: "India", dial: "+91", code: "IN" }, { name: "United States", dial: "+1", code: "US" }, { name: "United Kingdom", dial: "+44", code: "GB" }];
  const sel = selectedDial || "+91";
  return list.map(function(c){
    return "<option value='" + esc(c.dial) + "'" + (c.dial === sel ? " selected" : "") + ">" + esc(c.name + " (" + c.dial + ")") + "</option>";
  }).join("");
}

function buildCountryOptions(selectedCountry){
  const list = Array.isArray(publicPortalCfg.countries) && publicPortalCfg.countries.length
    ? publicPortalCfg.countries
    : [{ name: "India", dial: "+91", code: "IN" }, { name: "United States", dial: "+1", code: "US" }, { name: "United Kingdom", dial: "+44", code: "GB" }];
  const sel = selectedCountry || "India";
  return list.map(function(c){
    return "<option value='" + esc(c.name) + "'" + (c.name === sel ? " selected" : "") + ">" + esc(c.name) + "</option>";
  }).join("");
}

async function openSubadminSignupModal(){
  if(role === "subadmin"){
    showToast("Sub Admin Registration is not available inside the Sub Admin Dashboard.");
    return;
  }
  if(!publicPortalCfg.countries || !publicPortalCfg.countries.length){
    await ensurePublicConfig();
  }
  signupFlowState = { sessionId: "", mobileNumber: "", whatsappNumber: "", sameAsMobile: true, verified: false };
  renderSignupStep1();
}

function renderSignupStep1(){
  const waNotice = !publicPortalCfg.whatsappOtpConfigured
    ? "<div class='item' style='border-left:4px solid var(--warn);background:#251b0c;margin-bottom:10px'><span class='badge badge-warn'>WHATSAPP OTP SERVICE DIAGNOSTIC</span> Direct Meta WhatsApp OTP credentials may be unconfigured on this environment. Submitting will return live delivery status.</div>"
    : "";
  openRecordModal("Sub Admin Registration — Step 1 of 3", ""
    + waNotice
    + "<p class='muted' style='margin-top:0'>Verify your WhatsApp number with a 6-digit OTP to apply for a Sub Admin account. Main Admin approval is required before dashboard login.</p>"
    + "<label>Mobile Country Code &amp; Number *</label>"
    + "<div class='grid'>"
    + "<select id='signupMobDial'>" + buildDialOptions("+91") + "</select>"
    + "<input id='signupMobNum' type='tel' maxlength='15' placeholder='Enter mobile number'>"
    + "</div>"
    + "<label style='display:flex;align-items:center;gap:8px;margin-top:6px'><input id='signupSameAsMob' type='checkbox' checked onchange='toggleSignupSameMobile()'> WhatsApp number is same as Mobile Number</label>"
    + "<div id='signupWaBox' class='hidden'>"
    + "<label>WhatsApp Country Code &amp; Number *</label>"
    + "<div class='grid'>"
    + "<select id='signupWaDial'>" + buildDialOptions("+91") + "</select>"
    + "<input id='signupWaNum' type='tel' maxlength='15' placeholder='Enter WhatsApp number'>"
    + "</div></div>"
    + "<button id='signupStep1Btn' type='button' class='green' style='width:100%;margin-top:10px' onclick='submitSignupStep1()'>Send WhatsApp OTP</button>"
    + "<p id='signupStep1Msg' class='msg'></p>");
}

function toggleSignupSameMobile(){
  const same = !!$("signupSameAsMob")?.checked;
  if($("signupWaBox")) $("signupWaBox").classList.toggle("hidden", same);
}

async function submitSignupStep1(){
  const msg = $("signupStep1Msg");
  const btn = $("signupStep1Btn");
  const mobDial = $("signupMobDial")?.value || "+91";
  const mobNum = ($("signupMobNum")?.value || "").replace(/[^0-9]/g, "");
  const sameAsMobile = !!$("signupSameAsMob")?.checked;
  const waDial = sameAsMobile ? mobDial : ($("signupWaDial")?.value || mobDial);
  const waNum = sameAsMobile ? mobNum : ($("signupWaNum")?.value || "").replace(/[^0-9]/g, "");

  if(mobNum.length < 6){ if(msg) msg.textContent = "Enter a valid mobile number (at least 6 digits)."; return; }
  if(waNum.length < 6){ if(msg) msg.textContent = "Enter a valid WhatsApp number (at least 6 digits)."; return; }

  if(btn) btn.disabled = true;
  if(msg) msg.textContent = "Sending 6-digit WhatsApp OTP...";
  try{
    const r = await fetch("/api/subadmin/signup/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mobileCountryCode: mobDial,
        mobileNumber: mobNum,
        sameAsMobile: sameAsMobile,
        whatsappCountryCode: waDial,
        whatsappNumber: waNum
      })
    });
    const d = await r.json().catch(function(){ return {}; });
    if(!r.ok || !d.ok) throw Error(d.error || "Could not send WhatsApp OTP");
    signupFlowState = {
      sessionId: d.sessionId,
      mobileNumber: d.mobileNumber,
      whatsappNumber: d.whatsappNumber,
      sameAsMobile: !!d.sameAsMobile,
      verified: false
    };
    renderSignupStep2();
  }catch(e){
    if(msg) msg.textContent = e.message || "WhatsApp OTP delivery failed";
    if(btn) btn.disabled = false;
  }
}

function renderSignupStep2(){
  openRecordModal("Sub Admin Registration — Step 2 of 3 (OTP Verification)", ""
    + "<div class='item' style='border-left:3px solid var(--green)'>"
    + "<b>OTP Sent via WhatsApp:</b> " + esc(signupFlowState.whatsappNumber || "-")
    + "</div>"
    + "<label>Enter 6-Digit WhatsApp OTP *</label>"
    + "<input id='signupOtpCode' maxlength='8' inputmode='numeric' placeholder='e.g. 123456'>"
    + "<div class='item-actions' style='margin-top:10px'>"
    + "<button id='signupVerifyBtn' type='button' class='green' onclick='verifySignupOtp()'>Verify WhatsApp OTP</button>"
    + "<button id='signupResendBtn' type='button' class='secondary' onclick='resendSignupOtp()'>Resend OTP</button>"
    + "<button type='button' class='secondary' onclick='renderSignupStep1()'>Back</button>"
    + "</div>"
    + "<p id='signupStep2Msg' class='msg'></p>");
}

async function verifySignupOtp(){
  const msg = $("signupStep2Msg");
  const btn = $("signupVerifyBtn");
  const otpCode = ($("signupOtpCode")?.value || "").trim();
  if(!/^[0-9]{4,8}$/.test(otpCode)){ if(msg) msg.textContent = "Enter the 6-digit OTP sent to your WhatsApp."; return; }
  if(btn) btn.disabled = true;
  if(msg) msg.textContent = "Verifying OTP...";
  try{
    const r = await fetch("/api/subadmin/signup/verify-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: signupFlowState.sessionId, otpCode: otpCode })
    });
    const d = await r.json().catch(function(){ return {}; });
    if(!r.ok || !d.ok) throw Error(d.error || "OTP verification failed");
    signupFlowState.verified = true;
    renderSignupStep3();
  }catch(e){
    if(msg) msg.textContent = e.message || "Invalid OTP";
    if(btn) btn.disabled = false;
  }
}

async function resendSignupOtp(){
  const msg = $("signupStep2Msg");
  if(msg) msg.textContent = "Resending WhatsApp OTP...";
  try{
    const r = await fetch("/api/subadmin/signup/resend-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: signupFlowState.sessionId })
    });
    const d = await r.json().catch(function(){ return {}; });
    if(!r.ok || !d.ok) throw Error(d.error || "Could not resend OTP");
    if(msg) msg.textContent = "A new 6-digit OTP has been sent to " + esc(signupFlowState.whatsappNumber);
  }catch(e){
    if(msg) msg.textContent = e.message || "Resend failed";
  }
}

function renderSignupStep3(){
  openRecordModal("Sub Admin Registration — Step 3 of 3 (Applicant Profile)", ""
    + "<div class='item' style='border-left:3px solid var(--green)'>WhatsApp verified: <b>" + esc(signupFlowState.whatsappNumber) + "</b></div>"
    + "<div class='grid'>"
    + "<div><label>First Name *</label><input id='signupFirstName' maxlength='60' placeholder='e.g. Apurba' onblur='autoSuggestSignupUsername()'></div>"
    + "<div><label>Last Name *</label><input id='signupLastName' maxlength='60' placeholder='e.g. Mandal'></div>"
    + "</div>"
    + "<div class='grid'>"
    + "<div><label>Date of Birth *</label><input id='signupDob' type='date' onchange='autoSuggestSignupUsername()'></div>"
    + "<div><label>Country *</label><select id='signupCountry'>" + buildCountryOptions("India") + "</select></div>"
    + "</div>"
    + "<label>City / Location (Optional)</label>"
    + "<input id='signupLocation' maxlength='120' placeholder='City, State'>"
    + "<label>Desired Username * (Auto-suggested: FIRSTNAME+DDMM)</label>"
    + "<div style='display:flex;gap:8px;align-items:center'>"
    + "<input id='signupUsername' maxlength='40' placeholder='e.g. APURBA1507'>"
    + "<button type='button' class='secondary' onclick='autoSuggestSignupUsername()'>Suggest</button>"
    + "</div>"
    + "<div class='grid'>"
    + "<div><label>Password * (min 8 chars)</label><input id='signupPass' type='password' minlength='8' placeholder='Password'></div>"
    + "<div><label>Confirm Password *</label><input id='signupPass2' type='password' minlength='8' placeholder='Repeat password'></div>"
    + "</div>"
    + "<button id='signupStep3Btn' type='button' class='green' style='width:100%;margin-top:10px' onclick='submitSignupStep3()'>Submit Sub Admin Application</button>"
    + "<p id='signupStep3Msg' class='msg'></p>");
}

async function autoSuggestSignupUsername(){
  const fn = ($("signupFirstName")?.value || "").trim();
  const dob = ($("signupDob")?.value || "").trim();
  if(!fn) return;
  try{
    const r = await fetch("/api/subadmin/username/suggest?firstName=" + encodeURIComponent(fn) + "&dob=" + encodeURIComponent(dob));
    const d = await r.json();
    if(r.ok && d.ok && d.suggestedUsername && $("signupUsername") && !$("signupUsername").value.trim()){
      $("signupUsername").value = d.suggestedUsername;
    }
  }catch{}
}

async function submitSignupStep3(){
  const msg = $("signupStep3Msg");
  const btn = $("signupStep3Btn");
  const firstName = ($("signupFirstName")?.value || "").trim();
  const lastName = ($("signupLastName")?.value || "").trim();
  const dateOfBirth = ($("signupDob")?.value || "").trim();
  const country = ($("signupCountry")?.value || "").trim();
  const location = ($("signupLocation")?.value || "").trim();
  const username = ($("signupUsername")?.value || "").trim();
  const password = $("signupPass")?.value || "";
  const password2 = $("signupPass2")?.value || "";

  if(firstName.length < 2){ if(msg) msg.textContent = "First name must be at least 2 characters."; return; }
  if(!lastName){ if(msg) msg.textContent = "Last name is required."; return; }
  if(!dateOfBirth){ if(msg) msg.textContent = "Date of birth is required."; return; }
  if(!username){ if(msg) msg.textContent = "Username is required."; return; }
  if(password.length < 8){ if(msg) msg.textContent = "Password must be at least 8 characters."; return; }
  if(password !== password2){ if(msg) msg.textContent = "Passwords do not match."; return; }

  if(btn) btn.disabled = true;
  if(msg) msg.textContent = "Submitting application and generating official PDF...";
  try{
    const r = await fetch("/api/subadmin/signup/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: signupFlowState.sessionId,
        firstName: firstName,
        lastName: lastName,
        dateOfBirth: dateOfBirth,
        country: country,
        location: location,
        username: username,
        password: password
      })
    });
    const d = await r.json().catch(function(){ return {}; });
    if(!r.ok || !d.ok) throw Error(d.error || "Registration failed");
    renderSignupSuccess(d);
  }catch(e){
    if(msg) msg.textContent = e.message || "Registration failed";
    if(btn) btn.disabled = false;
  }
}

function renderSignupSuccess(d){
  const waUrl = d.whatsappGroupUrl || publicPortalCfg.whatsappGroupUrl || "https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2";
  openRecordModal("Application Submitted — " + esc(d.appId), ""
    + "<div class='key-box'>"
    + "<div style='font-weight:800;color:#62f3bd'>APPLICATION SUBMITTED (PENDING MAIN ADMIN APPROVAL)</div>"
    + "<div style='margin-top:8px'><b>Application ID:</b> <code>" + esc(d.appId) + "</code><br>"
    + "<b>Username:</b> @" + esc(d.username) + "<br>"
    + "<b>Status:</b> " + badgeFor(d.applicationStatus || "PENDING") + "</div>"
    + "<p class='muted' style='margin-top:8px'>Download your official application PDF and share it in the official WhatsApp group for faster Main Admin review.</p>"
    + "<div class='item-actions' style='margin-top:10px'>"
    + "<a class='btn green' href='" + esc(d.pdfUrl) + "' download='" + esc(d.appId) + "_application.pdf'>Download Official Application PDF</a>"
    + "<a data-wa-group-link='1' class='btn wa-btn' href='" + esc(waUrl) + "' target='_blank' rel='noopener'>Join WhatsApp Group</a>"
    + "<button id='signupConfirmSentBtn' type='button' class='secondary' onclick=\\"confirmApplicantPdfSent('" + esc(d.appId) + "','" + esc(d.pdfToken) + "')\\">I Sent PDF to WhatsApp Group</button>"
    + "</div>"
    + "<p id='signupConfirmMsg' class='msg'></p>"
    + "</div>");
}

async function confirmApplicantPdfSent(appId, pdfToken){
  const msg = $("signupConfirmMsg");
  const btn = $("signupConfirmSentBtn");
  if(btn) btn.disabled = true;
  try{
    const r = await fetch("/api/subadmin/application/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appId: appId, token: pdfToken })
    });
    const d = await r.json().catch(function(){ return {}; });
    if(!r.ok || !d.ok) throw Error(d.error || "Confirmation failed");
    if(msg) msg.textContent = "Confirmed! Main Admin can now see your submission confirmation.";
    showToast("Application submission confirmed!");
  }catch(e){
    if(msg) msg.textContent = e.message || "Confirmation failed";
    if(btn) btn.disabled = false;
  }
}

// ==========================================
// SUBADMIN DASHBOARD & ADD BALANCE HELPERS
// ==========================================
let subDashCache = null;

function toggleSubMode(){
  const m = $("smode").value;
  $("splanSelect").classList.toggle("hidden", m !== "plan");
  $("scustomDurBox").classList.toggle("hidden", m !== "duration");
  $("sexpiry").classList.toggle("hidden", m !== "expiry");
}

async function refreshSubDashboard(){
  await Promise.all([ensurePublicConfig(), loadSubDashboard(), loadWallet(), loadSubKeys(), loadMyTx()]);
}

async function loadSubDashboard(){
  try{
    const d = await request("/subadmin/dashboard");
    subDashCache = d;
    const p = d.profile || {};
    const st = d.stats || {};
    if($("subProfileMeta")) $("subProfileMeta").textContent = "ID: " + p.id + " • @" + p.username;
    if($("subProfileCard")){
      $("subProfileCard").innerHTML = ""
        + "<div class='grid'>"
        + "<div><b>Name:</b> " + esc((p.firstName + " " + p.lastName).trim() || p.username) + "</div>"
        + "<div><b>Username:</b> @" + esc(p.username) + "</div>"
        + "<div><b>Account Status:</b> " + badgeFor(p.accountStatus || "ACTIVE") + "</div>"
        + "<div><b>Verification:</b> M: " + badgeFor(p.mobileVerificationStatus || "UNVERIFIED") + " WA: " + badgeFor(p.whatsappVerificationStatus || "UNVERIFIED") + "</div>"
        + "</div>";
    }
    if($("subKpiBalance")) $("subKpiBalance").textContent = "₹" + Number(p.balance || 0);
    if($("subKpiTotalKeys")) $("subKpiTotalKeys").textContent = String(st.totalKeys || 0);
    if($("subKpiActiveKeys")) $("subKpiActiveKeys").textContent = String(st.activeKeys || 0);
    if($("subKpiUsedKeys")) $("subKpiUsedKeys").textContent = String(st.usedKeys || 0);
    if($("subKpiExpiredKeys")) $("subKpiExpiredKeys").textContent = String(st.expiredKeys || 0);
    renderSubBalanceRequestsList(d.balanceRequests || []);
    renderSubSubmittedFormsList(d.submittedForms || []);
  }catch(e){
    if($("subProfileCard")) $("subProfileCard").textContent = e.message || "Could not load dashboard";
  }
}

async function loadSubBalanceRequests(){
  try{
    const d = await request("/subadmin/balance/requests");
    renderSubBalanceRequestsList(d.balanceRequests || []);
  }catch(e){
    if($("subBalanceRequests")) $("subBalanceRequests").innerHTML = "<div class='item'><span class='badge badge-err'>ERROR</span> " + esc(e.message || "Could not load balance requests") + "</div>";
  }
}

async function loadSubSubmittedForms(){
  try{
    const d = await request("/subadmin/forms");
    renderSubSubmittedFormsList(d.forms || []);
  }catch(e){
    if($("subSubmittedFormsList")) $("subSubmittedFormsList").innerHTML = "<div class='item'><span class='badge badge-err'>ERROR</span> " + esc(e.message || "Could not load submitted forms") + "</div>";
  }
}

function renderSubSubmittedFormsList(list){
  const box = $("subSubmittedFormsList");
  const sum = $("subFormsSummary");
  if(!box) return;
  const pend = list.filter(function(f){ return ["PENDING","UNDER_REVIEW"].indexOf(f.status) >= 0; }).length;
  const app = list.filter(function(f){ return f.status === "APPROVED"; }).length;
  const rej = list.filter(function(f){ return f.status === "REJECTED"; }).length;
  if(sum) sum.textContent = "Pending / Under Review: " + pend + " | Approved: " + app + " | Rejected: " + rej;

  box.innerHTML = list.map(function(f){
    return "<div class='item'>"
      + "<div class='item-top'><div><span class='badge'>" + esc(f.formType) + "</span> <b>" + esc(f.subject) + "</b> &mdash; <span class='badge'>" + esc(f.id) + "</span> " + badgeFor(f.status) + "</div>"
      + "<div class='muted'>" + esc((f.createdAt || "").slice(0,19).replace("T"," ")) + "</div></div>"
      + "<div class='muted' style='margin-top:4px'>" + esc(f.detailsText || "") + "</div>"
      + (f.hasAttachment ? "<div class='muted' style='margin-top:4px'>Attachment: <b>" + esc(f.attachmentName || "Attached") + "</b> <button type='button' class='secondary' style='margin-left:6px' onclick=\\"viewMyFormAttachment('" + esc(f.id) + "')\\">View Attachment</button></div>" : "")
      + (f.adminNote ? "<div style='margin-top:4px;color:var(--accent)'><b>Admin Note:</b> " + esc(f.adminNote) + "</div>" : "")
      + "</div>";
  }).join("") || "<div class='item muted'>No forms submitted yet.</div>";
}

async function viewMyFormAttachment(formId){
  try{
    const d = await request("/subadmin/forms/attachment?formId=" + encodeURIComponent(formId));
    const att = d.attachment;
    if(att.mimeType && att.mimeType.indexOf("image/") === 0){
      openRecordModal("My Form Attachment — " + formId, "<div class='shot-stage'><img src='" + att.dataUrl + "' alt='Attachment' style='max-width:100%;height:auto;border-radius:8px'></div>");
    }else{
      openRecordModal("My Form Attachment — " + formId, "<a class='btn green' href='" + att.dataUrl + "' download='" + esc(att.fileName || "attachment") + "'>Download " + esc(att.fileName || "Attachment") + "</a>");
    }
  }catch(e){
    alert(e.message || "Could not load attachment");
  }
}

async function submitSubForm(){
  const msg = $("subFormMsg");
  const btn = $("subFormSubmitBtn");
  const formType = $("subFormType")?.value || "GENERAL_FORM";
  const subject = ($("subFormSubject")?.value || "").trim();
  const details = ($("subFormDetails")?.value || "").trim();
  const file = $("subFormFile")?.files?.[0];

  if(subject.length < 3){ if(msg) msg.textContent = "Subject must be at least 3 characters."; return; }
  if(details.length < 3){ if(msg) msg.textContent = "Details must be at least 3 characters."; return; }
  if(file && file.size > 1536 * 1024){ if(msg) msg.textContent = "Attachment exceeds 1.5 MB limit."; return; }

  const form = new FormData();
  form.append("formType", formType);
  form.append("subject", subject);
  form.append("details", details);
  if(file) form.append("attachment", file, file.name || "attachment");

  if(btn) btn.disabled = true;
  if(msg) msg.textContent = "Submitting form...";
  try{
    const r = await fetch("/api/subadmin/forms", {
      method: "POST",
      headers: { "Authorization": "Bearer " + token },
      body: form
    });
    const d = await r.json();
    if(!r.ok || !d.ok) throw Error(d.error || "Form submission failed");
    if($("subFormSubject")) $("subFormSubject").value = "";
    if($("subFormDetails")) $("subFormDetails").value = "";
    if($("subFormFile")) $("subFormFile").value = "";
    if(msg) msg.textContent = "Submitted! Form ID: " + d.form.id + " (Status: " + d.form.status + ")";
    showToast("Form submitted to Main Admin (" + d.form.id + ")");
    await loadSubSubmittedForms();
  }catch(e){
    if(msg) msg.textContent = e.message || "Form submission failed";
  }finally{
    if(btn) btn.disabled = false;
  }
}

function renderSubBalanceRequestsList(list){
  const box = $("subBalanceRequests");
  const sum = $("subBalReqSummary");
  if(!box) return;
  const pend = list.filter(function(r){ return ["PENDING","PENDING_REVIEW","UNDER_REVIEW"].indexOf(r.status) >= 0; }).length;
  const app = list.filter(function(r){ return r.status === "APPROVED"; }).length;
  const rej = list.filter(function(r){ return r.status === "REJECTED"; }).length;
  if(sum) sum.textContent = "Pending/Review: " + pend + " | Approved: " + app + " | Rejected: " + rej;

  box.innerHTML = list.map(function(r){
    const dupWarn = Number(r.duplicate_screenshot_warning) === 1;
    return "<div class='item'>"
      + "<div class='item-top'><div><b>₹" + Number(r.amount || 0) + "</b> &mdash; <span class='badge'>" + esc(r.id) + "</span> " + badgeFor(r.status)
      + (dupWarn ? " <span class='badge badge-warn'>DUPLICATE IMAGE WARNING</span>" : "") + "</div>"
      + "<div class='muted'>" + esc((r.created_at || "").slice(0,19).replace("T"," ")) + "</div></div>"
      + "<div class='muted' style='margin-top:4px'>Method: " + esc(r.payment_method) + (r.utr_ref ? " | UTR: " + esc(r.utr_ref) : "") + " | Receiver: " + esc(r.recipient_upi) + "</div>"
      + (r.admin_note ? "<div class='muted' style='margin-top:4px'>Admin Note: " + esc(r.admin_note) + "</div>" : "")
      + "</div>";
  }).join("") || "<div class='item muted'>No balance requests submitted yet.</div>";
}

function openSubAddBalanceModal(){
  const upiId = (subDashCache && subDashCache.paymentConfig && subDashCache.paymentConfig.upiId) || (publicPortalCfg.upiConfigured ? publicPortalCfg.upiId : "") || "";
  const payeeName = (subDashCache && subDashCache.paymentConfig && subDashCache.paymentConfig.payeeName) || publicPortalCfg.payeeName || "";
  if(!upiId){
    showToast("Payment receiver UPI ID is not configured by Main Admin.");
  }
  openRecordModal("Add Balance Request (Custom Amount)", ""
    + (upiId
        ? "<div class='item' style='border-left:3px solid var(--green)'>"
          + "<b>Payment Instructions:</b><br>"
          + "Send your chosen amount directly via UPI to <b>" + esc(upiId) + "</b>" + (payeeName ? " (" + esc(payeeName) + ")" : "") + ".<br>"
          + "Then upload your full payment screenshot below. Main Admin will verify and credit your wallet."
          + "</div>"
        : "<div class='item' style='border-left:3px solid var(--danger);background:#2b1118'><span class='badge badge-err'>UPI NOT CONFIGURED</span> Receiver UPI ID is not configured right now. Contact Main Admin before sending payment.</div>")
    + "<label>Enter Amount (₹) * — No package required</label>"
    + "<input id='balReqAmt' type='number' min='1' placeholder='e.g. 500, 1000, 2000, 5000, 10000'>"
    + "<label>Payment Method *</label>"
    + "<select id='balReqMethod'>"
    + "<option value='PHONEPE'>PhonePe</option>"
    + "<option value='GPAY'>Google Pay</option>"
    + "<option value='PAYTM'>Paytm</option>"
    + "<option value='BHIM'>BHIM UPI</option>"
    + "<option value='UPI_OTHER'>Other UPI App</option>"
    + "<option value='BANK_TRANSFER'>Bank Transfer</option>"
    + "</select>"
    + "<label>Transaction Reference / UTR (Optional, prevents duplicates)</label>"
    + "<input id='balReqUtr' maxlength='80' placeholder='12-digit UTR or transaction reference'>"
    + "<label>Upload Payment Screenshot * (JPG, PNG, WebP, max 1.5 MB)</label>"
    + "<input id='balReqFile' type='file' accept='.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp' onchange='previewBalReqShot()'>"
    + "<div id='balReqPreview' class='hidden' style='margin:8px 0;text-align:center'><img id='balReqPreviewImg' alt='Preview' style='max-width:100%;max-height:240px;border-radius:8px;border:1px solid var(--border)'></div>"
    + "<button id='balReqSubmitBtn' type='button' class='green' style='width:100%;margin-top:8px' onclick='submitSubBalanceRequest()'>SUBMIT BALANCE REQUEST</button>"
    + "<p id='balReqMsg' class='msg'></p>");
}

function previewBalReqShot(){
  const file = $("balReqFile")?.files?.[0];
  const wrap = $("balReqPreview");
  const img = $("balReqPreviewImg");
  if(!file || !wrap || !img){ wrap?.classList.add("hidden"); return; }
  const reader = new FileReader();
  reader.onload = function(ev){ img.src = ev.target.result; wrap.classList.remove("hidden"); };
  reader.readAsDataURL(file);
}

async function submitSubBalanceRequest(){
  const msg = $("balReqMsg");
  const btn = $("balReqSubmitBtn");
  const amount = Number($("balReqAmt")?.value);
  const paymentMethod = $("balReqMethod")?.value || "UPI_OTHER";
  const utrRef = ($("balReqUtr")?.value || "").trim();
  const file = $("balReqFile")?.files?.[0];

  if(!Number.isSafeInteger(amount) || amount < 1){ if(msg) msg.textContent = "Enter a valid positive whole amount (e.g. 500, 1000)."; return; }
  if(!file){ if(msg) msg.textContent = "Please attach a payment screenshot image."; return; }
  if(file.size > 1536 * 1024){ if(msg) msg.textContent = "Screenshot exceeds 1.5 MB limit."; return; }

  const form = new FormData();
  form.append("amount", String(amount));
  form.append("paymentMethod", paymentMethod);
  form.append("utrRef", utrRef);
  form.append("screenshot", file, file.name || "payment.png");

  if(btn) btn.disabled = true;
  if(msg) msg.textContent = "Uploading screenshot & submitting request...";
  try{
    const r = await fetch("/api/subadmin/balance/request", {
      method: "POST",
      headers: { "Authorization": "Bearer " + token },
      body: form
    });
    const d = await r.json();
    if(!r.ok || !d.ok) throw Error(d.error || "Balance request failed");
    closeRecordModal();
    showToast(
      "Balance request submitted (" + d.balanceRequestId + "). "
      + (d.duplicateScreenshotWarning ? "Repeated image warning attached; awaiting Main Admin review." : "Awaiting Main Admin review.")
    );
    await loadSubBalanceRequests();
  }catch(e){
    if(msg) msg.textContent = e.message;
    if(btn) btn.disabled = false;
  }
}

async function loadWallet(){
  const d = await request("/subadmin/me");
  cachedPlans = d.plans || [];
  $("wallet").textContent = "User: " + d.username + " | Available Balance: ₹" + d.balance;
  if($("subKpiBalance")) $("subKpiBalance").textContent = "₹" + Number(d.balance || 0);
  $("subPlansBanner").textContent = "Server Pricing: " + (cachedPlans.map(function(p){ return p.name + " ₹" + p.price; }).join(" • ") || "None");
  if($("splanSelect")) $("splanSelect").innerHTML = cachedPlans.map(function(p){ return "<option value='" + esc(p.id) + "'>" + esc(p.name) + " — ₹" + p.price + "</option>"; }).join("") || "<option value=''>No plans</option>";
}
async function loadSubKeys(){
  const d = await request("/subadmin/keys");
  $("subkeys").innerHTML = (d.keys || []).map(function(k){
    return "<div class='item'><b>" + esc(k.key_hint) + "</b> | Status: " + badgeFor(k.status) + " | Devices: " + k.device_count + "/" + k.max_devices + " | Expiry: " + esc((k.expires_at || "").slice(0,19).replace("T"," ")) + "<br>"
      + "<div class='item-actions'>"
      + "<button type='button' class='secondary' onclick=\\"copyKey('" + esc(k.key_hint) + "')\\">COPY KEY</button>"
      + "<button type='button' onclick=\\"subKeyStatus('" + esc(k.key_hint) + "',true)\\">Disable</button>"
      + "<button type='button' onclick=\\"subKeyStatus('" + esc(k.key_hint) + "',false)\\">Enable</button>"
      + "<button type='button' class='danger' onclick=\\"subDeleteKey('" + esc(k.key_hint) + "')\\">Delete</button></div></div>";
  }).join("") || "<div class='item muted'>No keys generated yet.</div>";
}
async function makeSubKey(){
  const btn = $("subGenKeyBtn");
  if(btn) btn.disabled = true;
  try{
    const m = $("smode").value;
    let body = { requestId: crypto.randomUUID(), customSuffix: $("scustomSuffix").value.trim() };
    if(m === "plan") body.planId = $("splanSelect").value;
    else if(m === "expiry") body.expiresAt = new Date($("sexpiry").value).toISOString();
    else body.durationMinutes = Number($("sdays").value)*1440 + Number($("shours").value)*60 + Number($("sminutes").value);
    const d = await request("/subadmin/keys/generate", "POST", body);
    $("snewkey").textContent = d.key + "\\nPlan: " + d.planName + "\\nExpires: " + d.expiresAt;
    $("smsg").textContent = "Key created successfully!";
    await refreshSubDashboard();
  }catch(e){
    $("smsg").textContent = e.message;
  }finally{
    if(btn) btn.disabled = false;
  }
}
async function subKeyStatus(key, revoked){ await request("/subadmin/keys/status", "POST", { key: key, revoked: revoked }); await loadSubKeys(); }
async function subDeleteKey(key){ if(!confirm("Delete key?")) return; await request("/subadmin/keys/delete", "POST", { key: key }); await loadSubKeys(); }
async function loadMyTx(){
  const d = await request("/subadmin/wallet/transactions");
  $("mytx").innerHTML = (d.transactions || []).map(function(t){
    return "<div class='item'><div class='item-top'><div><b>" + esc(fmtWalletTypeLabel(t.type)) + "</b> &mdash; <b>₹" + Number(t.amount || 0) + "</b></div><div class='muted'>" + esc((t.created_at || "").slice(0,19).replace("T"," ")) + "</div></div>"
      + "<div class='muted' style='margin-top:4px'>Balance: ₹" + Number(t.balance_before || 0) + " &rarr; ₹" + Number(t.balance_after || 0) + (t.note ? " | " + esc(t.note) : "") + "</div></div>";
  }).join("") || "<div class='item muted'>No wallet transactions yet.</div>";
}
async function loadMyKeyTx(){
  const d = await request("/subadmin/key-transactions");
  $("mytx").innerHTML = (d.transactions || []).map(function(t){
    return "<div class='item'><b>" + esc(t.action_type) + "</b> | " + esc(t.key_hint) + " | ₹" + Number(t.charged_amount || 0) + " | " + esc((t.created_at || "").slice(0,19).replace("T"," ")) + "</div>";
  }).join("") || "<div class='item muted'>No key transactions yet.</div>";
}

// ==========================================
// PURE-JS QR CODE SVG ENCODER (Byte Mode, ECC L, V1-V11)
// ==========================================
const QR_GF_EXP = new Uint8Array(512);
const QR_GF_LOG = new Uint8Array(256);
(function(){
  let x = 1;
  for(let i = 0; i < 255; i++){
    QR_GF_EXP[i] = x; QR_GF_LOG[x] = i; x <<= 1; if(x & 256) x ^= 0x11d;
  }
  for(let i = 255; i < 512; i++) QR_GF_EXP[i] = QR_GF_EXP[i - 255];
})();
function qrGfMul(a, b){ return (a === 0 || b === 0) ? 0 : QR_GF_EXP[QR_GF_LOG[a] + QR_GF_LOG[b]]; }
function qrRsGenPoly(ecLen){
  let p = [1];
  for(let i = 0; i < ecLen; i++){
    const next = new Array(p.length + 1).fill(0), root = QR_GF_EXP[i];
    for(let j = 0; j < p.length; j++){ next[j] ^= p[j]; next[j + 1] ^= qrGfMul(p[j], root); }
    p = next;
  }
  return p;
}
function qrRsEncode(data, ecLen){
  const gen = qrRsGenPoly(ecLen), res = new Uint8Array(data.length + ecLen);
  res.set(data);
  for(let i = 0; i < data.length; i++){
    const coef = res[i];
    if(coef !== 0){ for(let j = 0; j < gen.length; j++) res[i + j] ^= qrGfMul(gen[j], coef); }
  }
  return res.slice(data.length);
}
const QR_SPEC_L = [
  null,
  [1,19,7,1,19,0,0,[]],[2,34,10,1,34,0,0,[6,18]],[3,55,15,1,55,0,0,[6,22]],
  [4,80,20,1,80,0,0,[6,26]],[5,108,26,1,108,0,0,[6,30]],[6,136,18,2,68,0,0,[6,34]],
  [7,156,20,2,78,0,0,[6,22,38]],[8,194,24,2,97,0,0,[6,24,42]],[9,232,30,2,116,0,0,[6,26,46]],
  [10,274,18,2,68,2,69,[6,28,50]],[11,324,20,4,81,0,0,[6,30,54]]
];
function encodeQrCodeMatrix(text){
  const bytes = new TextEncoder().encode(String(text || ""));
  let spec = QR_SPEC_L[11];
  for(let v = 1; v < QR_SPEC_L.length; v++){
    const s = QR_SPEC_L[v];
    if(4 + (v >= 10 ? 16 : 8) + bytes.length * 8 <= s[1] * 8){ spec = s; break; }
  }
  const ver = spec[0], totalData = spec[1], ecPerBlock = spec[2], bits = [];
  function pushBits(val, len){ for(let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); }
  pushBits(4, 4);
  const maxBytes = Math.min(bytes.length, totalData - (ver >= 10 ? 3 : 2));
  pushBits(maxBytes, ver >= 10 ? 16 : 8);
  for(let i = 0; i < maxBytes; i++) pushBits(bytes[i], 8);
  for(let i = 0; i < 4 && bits.length < totalData * 8; i++) bits.push(0);
  while(bits.length % 8 !== 0) bits.push(0);
  const dataCW = [];
  for(let i = 0; i < bits.length; i += 8){ let b = 0; for(let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; dataCW.push(b); }
  let padIdx = 0; while(dataCW.length < totalData) dataCW.push((padIdx++ % 2 === 0) ? 0xec : 0x11);
  const blocks = [], ecBlocks = []; let offset = 0;
  for(let i = 0; i < spec[3]; i++){ const blk = Uint8Array.from(dataCW.slice(offset, offset + spec[4])); offset += spec[4]; blocks.push(blk); ecBlocks.push(qrRsEncode(blk, ecPerBlock)); }
  for(let i = 0; i < spec[5]; i++){ const blk = Uint8Array.from(dataCW.slice(offset, offset + spec[6])); offset += spec[6]; blocks.push(blk); ecBlocks.push(qrRsEncode(blk, ecPerBlock)); }
  const finalCW = [], maxDataLen = Math.max(spec[4], spec[6] || 0);
  for(let i = 0; i < maxDataLen; i++) for(let b = 0; b < blocks.length; b++) if(i < blocks[b].length) finalCW.push(blocks[b][i]);
  for(let i = 0; i < ecPerBlock; i++) for(let b = 0; b < ecBlocks.length; b++) finalCW.push(ecBlocks[b][i]);
  const size = ver * 4 + 17, grid = Array.from({ length: size }, function(){ return new Int8Array(size); }), isFn = Array.from({ length: size }, function(){ return new Uint8Array(size); });
  function setFn(r, c, val){ if(r >= 0 && r < size && c >= 0 && c < size){ grid[r][c] = val ? 1 : 0; isFn[r][c] = 1; } }
  function drawFinder(r0, c0){
    for(let dr = -1; dr <= 7; dr++) for(let dc = -1; dc <= 7; dc++){
      const r = r0 + dr, c = c0 + dc;
      if(r >= 0 && r < size && c >= 0 && c < size) setFn(r, c, (dr>=0&&dr<=6&&dc>=0&&dc<=6)&&(dr===0||dr===6||dc===0||dc===6||(dr>=2&&dr<=4&&dc>=2&&dc<=4)));
    }
  }
  drawFinder(0,0); drawFinder(0,size-7); drawFinder(size-7,0);
  for(let i = 8; i < size - 8; i++){ if(!isFn[6][i]) setFn(6,i,i%2===0); if(!isFn[i][6]) setFn(i,6,i%2===0); }
  const align = spec[7];
  for(let i = 0; i < align.length; i++) for(let j = 0; j < align.length; j++){
    const cr = align[i], cc = align[j]; if(isFn[cr][cc]) continue;
    for(let dr = -2; dr <= 2; dr++) for(let dc = -2; dc <= 2; dc++) setFn(cr+dr,cc+dc,Math.max(Math.abs(dr),Math.abs(dc))!==1);
  }
  for(let i = 0; i < 9; i++) if(i !== 6){ if(!isFn[8][i]) setFn(8,i,0); if(!isFn[i][8]) setFn(i,8,0); }
  for(let i = 0; i < 8; i++){ setFn(8,size-1-i,0); if(i<7) setFn(size-1-i,8,0); }
  setFn(size-8,8,1);
  if(ver >= 7){
    let vrem = ver; for(let i = 0; i < 12; i++) vrem = (vrem << 1) ^ (((vrem >> 11) & 1) * 0x1f25);
    const vbits = (ver << 12) | vrem;
    for(let i = 0; i < 18; i++){ const bit = (vbits >> i) & 1; const r = Math.floor(i/3), c = size - 11 + (i%3); setFn(r,c,bit); setFn(c,r,bit); }
  }
  const streamBits = [];
  for(let i = 0; i < finalCW.length; i++) for(let b = 7; b >= 0; b--) streamBits.push((finalCW[i] >> b) & 1);
  let bitIdx = 0, dirUp = true;
  for(let col = size - 1; col > 0; col -= 2){
    if(col === 6) col--;
    for(let i = 0; i < size; i++){
      const r = dirUp ? (size - 1 - i) : i;
      for(let c = col; c >= col - 1; c--) if(!isFn[r][c]) grid[r][c] = bitIdx < streamBits.length ? streamBits[bitIdx++] : 0;
    }
    dirUp = !dirUp;
  }
  let bestPenalty = Infinity, bestGrid = grid;
  for(let m = 0; m < 8; m++){
    const cand = grid.map(function(row, r){
      const nr = Int8Array.from(row);
      for(let c = 0; c < size; c++){
        if(isFn[r][c]) continue;
        let inv = false;
        if(m===0) inv=(r+c)%2===0; else if(m===1) inv=r%2===0; else if(m===2) inv=c%3===0; else if(m===3) inv=(r+c)%3===0;
        else if(m===4) inv=(Math.floor(r/2)+Math.floor(c/3))%2===0; else if(m===5) inv=((r*c)%2+(r*c)%3)===0;
        else if(m===6) inv=(((r*c)%2+(r*c)%3)%2)===0; else inv=(((r+c)%2+(r*c)%3)%2)===0;
        if(inv) nr[c] ^= 1;
      }
      return nr;
    });
    const fmtData = (1 << 3) | m; let frem = fmtData << 10;
    for(let i = 14; i >= 10; i--) if((frem >> i) & 1) frem ^= (0x537 << (i - 10));
    const fmt = ((fmtData << 10) | frem) ^ 0x5412;
    for(let i = 0; i <= 5; i++){ cand[8][i] = (fmt >> i) & 1; cand[size - 1 - i][8] = (fmt >> i) & 1; }
    cand[8][7] = (fmt >> 6) & 1; cand[size - 7][8] = (fmt >> 6) & 1;
    cand[8][8] = (fmt >> 7) & 1; cand[8][size - 8] = (fmt >> 7) & 1;
    cand[7][8] = (fmt >> 8) & 1; cand[8][size - 7] = (fmt >> 8) & 1;
    for(let i = 9; i < 15; i++){ cand[14 - i][8] = (fmt >> i) & 1; cand[8][size - 15 + i] = (fmt >> i) & 1; }
    let pen = 0, dark = 0;
    for(let r = 0; r < size; r++){
      let runH = 1, runV = 1;
      for(let c = 0; c < size; c++){
        if(cand[r][c]) dark++;
        if(c > 0){
          if(cand[r][c] === cand[r][c-1]) runH++; else { if(runH >= 5) pen += runH - 2; runH = 1; }
          if(cand[c][r] === cand[c-1][r]) runV++; else { if(runV >= 5) pen += runV - 2; runV = 1; }
        }
        if(r < size - 1 && c < size - 1){ const v = cand[r][c]; if(v === cand[r+1][c] && v === cand[r][c+1] && v === cand[r+1][c+1]) pen += 3; }
      }
      if(runH >= 5) pen += runH - 2; if(runV >= 5) pen += runV - 2;
    }
    pen += Math.floor(Math.abs(dark * 100 / (size * size) - 50) / 5) * 10;
    if(pen < bestPenalty){ bestPenalty = pen; bestGrid = cand; }
  }
  return bestGrid;
}
function renderUpiQrSvg(text){
  const mat = encodeQrCodeMatrix(text), n = mat.length, q = 3, dim = n + q * 2;
  let path = "";
  for(let r = 0; r < n; r++) for(let c = 0; c < n; c++) if(mat[r][c]) path += "M" + (c + q) + "," + (r + q) + "h1v1h-1z";
  return "<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220' viewBox='0 0 " + dim + " " + dim + "' shape-rendering='crispEdges'><rect width='100%' height='100%' fill='#ffffff'/><path d='" + path + "' fill='#000000'/></svg>";
}

${LOGIN_ANIMATION_JS}

// Initial boot
if(token && role){
  start().catch(function(e){ alert(e.message); logout(); });
}else{
  showView();
  ensurePublicConfig().then(function(){
    if(!role && (location.pathname.indexOf("signup") >= 0 || location.pathname.indexOf("register") >= 0 || location.hash === "#signup" || location.hash === "#register")){
      openSubadminSignupModal();
    }
  });
  loadCustomerApps();
  restoreActivePubOrder();
  if(location.hash === "#buy" || new URLSearchParams(location.search).get("buy") === "1"){
    openPublicBuy();
  }
}
</script>
</body>
</html>`;
