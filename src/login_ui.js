export const LOGIN_CYBER_CSS = `
:root{
  --cyber-bg:#030604;
  --cyber-surface:#07110c;
  --cyber-glass:rgba(8,19,13,0.78);
  --cyber-glass-strong:rgba(6,15,10,0.88);
  --cyber-neon:#00ff88;
  --cyber-neon-bright:#5cffb3;
  --cyber-emerald:#064e32;
  --cyber-emerald-deep:#042b1c;
  --cyber-border:rgba(0,255,136,0.24);
  --cyber-border-strong:rgba(0,255,136,0.58);
  --cyber-text:#f3fff8;
  --cyber-muted:#97b0a3;
  --cyber-danger:#ff4d6d;
}

html,body{
  max-width:100%;
  overflow-x:hidden;
}

body.ul-login-mode{
  background:var(--cyber-bg);
  color:var(--cyber-text);
}

/* ==========================================
   MULTI-LAYER CYBER ANIMATED BACKGROUND
========================================== */
.ul-cyber-bg{
  position:fixed;
  inset:0;
  z-index:0;
  overflow:hidden;
  pointer-events:none;
  background:
    radial-gradient(circle at 50% 12%, rgba(0,255,136,0.12), transparent 52%),
    radial-gradient(circle at 15% 80%, rgba(6,78,50,0.26), transparent 50%),
    radial-gradient(circle at 85% 78%, rgba(0,180,100,0.14), transparent 48%),
    linear-gradient(180deg, #020403 0%, #040b07 52%, #020503 100%);
}
.ul-cyber-bg.hidden{display:none!important}

.ul-ambient-orb{
  position:absolute;
  border-radius:50%;
  filter:blur(58px);
  will-change:transform,opacity;
  animation:ulOrbFloat 14s ease-in-out infinite alternate;
}
.ul-ambient-orb-1{
  width:420px;height:420px;
  top:-120px;left:calc(50% - 210px);
  background:radial-gradient(circle, rgba(0,255,136,0.22), rgba(6,78,50,0.06) 65%, transparent 75%);
}
.ul-ambient-orb-2{
  width:360px;height:360px;
  bottom:-100px;right:-80px;
  background:radial-gradient(circle, rgba(0,210,115,0.18), rgba(4,43,28,0.05) 68%, transparent 76%);
  animation-delay:-7s;
  animation-duration:18s;
}

.ul-cyber-grid-wrap{
  position:absolute;
  inset:0;
  perspective:780px;
  overflow:hidden;
  mask-image:linear-gradient(to bottom, transparent 5%, rgba(0,0,0,0.85) 38%, rgba(0,0,0,0.95) 85%, transparent 100%);
  -webkit-mask-image:linear-gradient(to bottom, transparent 5%, rgba(0,0,0,0.85) 38%, rgba(0,0,0,0.95) 85%, transparent 100%);
}
.ul-cyber-grid{
  position:absolute;
  left:-35%;
  right:-35%;
  top:18%;
  bottom:-55%;
  transform-origin:center top;
  transform:rotateX(64deg) translate3d(var(--bg-px,0px), var(--bg-py,0px), 0);
  background-image:
    linear-gradient(to right, rgba(0,255,136,0.12) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(0,255,136,0.14) 1px, transparent 1px);
  background-size:48px 48px;
  animation:ulGridFlow 9s linear infinite;
  will-change:background-position;
}
.ul-cyber-grid-pulse{
  position:absolute;
  inset:0;
  background:radial-gradient(ellipse at 50% 42%, rgba(0,255,136,0.14), transparent 60%);
  animation:ulPulseGlow 5.5s ease-in-out infinite;
}

.ul-geo-pattern{
  position:absolute;
  top:50%;
  left:50%;
  width:720px;
  height:720px;
  margin-left:-360px;
  margin-top:-360px;
  opacity:0.11;
  animation:ulSlowRotate 64s linear infinite;
  will-change:transform;
}

.ul-streams{
  position:absolute;
  inset:0;
  overflow:hidden;
}
.ul-stream{
  position:absolute;
  top:-35%;
  width:2px;
  height:36%;
  background:linear-gradient(to bottom, transparent, rgba(0,255,136,0.65), rgba(92,255,179,0.9), transparent);
  box-shadow:0 0 12px rgba(0,255,136,0.45);
  opacity:0;
  will-change:transform,opacity;
  animation:ulStreamFall 7.5s linear infinite;
}
.ul-stream-1{left:9%;animation-duration:7.2s;animation-delay:0s}
.ul-stream-2{left:22%;animation-duration:9.4s;animation-delay:-3.2s}
.ul-stream-3{left:78%;animation-duration:8.1s;animation-delay:-1.7s}
.ul-stream-4{left:91%;animation-duration:10.3s;animation-delay:-5.1s}
.ul-stream-diag{
  width:1.5px;
  height:42%;
  left:35%;
  transform:rotate(24deg);
  animation:ulStreamDiag 11s linear infinite;
  animation-delay:-4s;
}
.ul-stream-diag-2{
  width:1.5px;
  height:38%;
  left:66%;
  transform:rotate(-22deg);
  animation:ulStreamDiag2 12.5s linear infinite;
  animation-delay:-6.5s;
}

#ulCyberCanvas{
  position:absolute;
  inset:0;
  width:100%;
  height:100%;
  display:block;
}

/* ==========================================
   PORTAL WRAPPER & VIEW TRANSITIONS
========================================== */
.public-wrap{
  position:relative;
  z-index:2;
  max-width:1060px;
  margin:0 auto;
  padding:16px 14px 36px;
}

.ul-view-enter{
  animation:ulViewReveal .45s cubic-bezier(.22,1,.36,1) both;
}

.ul-topbar-strip{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
  flex-wrap:wrap;
  margin-bottom:14px;
}
.ul-telemetry-pill{
  display:inline-flex;
  align-items:center;
  gap:8px;
  padding:6px 12px;
  border-radius:999px;
  background:rgba(5,20,13,0.78);
  border:1px solid rgba(0,255,136,0.28);
  color:var(--cyber-neon-bright);
  font-size:11.5px;
  font-weight:700;
  letter-spacing:.7px;
  text-transform:uppercase;
  box-shadow:0 4px 18px rgba(0,0,0,0.45);
}
.ul-pulse-dot{
  width:8px;height:8px;border-radius:50%;
  background:var(--cyber-neon);
  box-shadow:0 0 10px var(--cyber-neon);
  animation:ulDotBlink 1.8s ease-in-out infinite;
}
.ul-motion-btn{
  background:rgba(8,22,15,0.82);
  color:var(--cyber-muted);
  border:1px solid rgba(0,255,136,0.22);
  border-radius:999px;
  padding:8px 14px;
  min-height:48px;
  font-size:11.5px;
  font-weight:700;
  margin:0;
  transition:border-color .2s,color .2s,background .2s;
}
.ul-motion-btn:hover{
  border-color:var(--cyber-neon);
  color:var(--cyber-text);
  background:rgba(10,32,21,0.92);
}

/* ==========================================
   3D ULTRA LOADER LOGO & HOLOGRAPHIC HEADER
========================================== */
.ul-hero-header{
  text-align:center;
  padding:6px 8px 18px;
  position:relative;
}
.ul-logo-stage{
  position:relative;
  width:136px;
  height:136px;
  margin:0 auto 14px;
  display:flex;
  align-items:center;
  justify-content:center;
  perspective:900px;
  transform-style:preserve-3d;
}
.ul-holo-ring{
  position:absolute;
  border-radius:50%;
  pointer-events:none;
}
.ul-holo-ring-1{
  inset:-4px;
  border:1.5px dashed rgba(0,255,136,0.42);
  box-shadow:0 0 18px rgba(0,255,136,0.14);
  animation:ulSpinCW 18s linear infinite;
}
.ul-holo-ring-2{
  inset:8px;
  border:1px solid rgba(0,255,136,0.22);
  border-top-color:var(--cyber-neon);
  border-bottom-color:var(--cyber-emerald);
  animation:ulSpinCCW 11s linear infinite;
}
.ul-holo-radar{
  position:absolute;
  inset:4px;
  border-radius:50%;
  background:conic-gradient(from 0deg, rgba(0,255,136,0.24), transparent 34%, transparent 100%);
  animation:ulSpinCW 4.5s linear infinite;
  opacity:.75;
}
.ul-logo-3d{
  position:relative;
  width:96px;
  height:96px;
  border-radius:24px;
  display:flex;
  align-items:center;
  justify-content:center;
  background:radial-gradient(circle at 30% 25%, rgba(0,255,136,0.18), rgba(4,16,10,0.92) 72%);
  border:1px solid rgba(0,255,136,0.45);
  box-shadow:
    0 12px 32px rgba(0,0,0,0.75),
    0 0 26px rgba(0,255,136,0.28),
    inset 0 1px 1px rgba(255,255,255,0.22);
  overflow:hidden;
  transform:rotateX(var(--logo-rx,0deg)) rotateY(var(--logo-ry,0deg));
  transition:transform .22s ease-out, box-shadow .25s ease;
  animation:ulLogoFloat 5.2s ease-in-out infinite;
  will-change:transform;
}
.ul-logo-3d::after{
  content:"";
  position:absolute;
  top:-60%;
  left:-80%;
  width:55%;
  height:220%;
  background:linear-gradient(110deg, transparent, rgba(255,255,255,0.28), rgba(0,255,136,0.28), transparent);
  transform:rotate(20deg);
  animation:ulHoloSweep 4.8s ease-in-out infinite;
  pointer-events:none;
}
.ul-logo-svg{
  width:72px;
  height:72px;
  filter:drop-shadow(0 0 10px rgba(0,255,136,0.55));
}

.ul-brand-title{
  position:relative;
  display:inline-block;
  margin:0;
  font-size:clamp(26px, 5vw, 38px);
  font-weight:900;
  letter-spacing:3px;
  line-height:1.12;
  background:linear-gradient(92deg, #ffffff 0%, #8effc8 45%, #00ff88 65%, #e8fff4 100%);
  background-size:220% auto;
  -webkit-background-clip:text;
  background-clip:text;
  color:transparent;
  text-shadow:0 0 28px rgba(0,255,136,0.22);
  animation:ulTextShine 6s linear infinite, ulSubtleGlitch 9s infinite;
}
.ul-brand-sub{
  margin:7px auto 0;
  max-width:560px;
  color:var(--cyber-muted);
  font-size:13.5px;
  letter-spacing:.35px;
}

/* ==========================================
   3D GLASSMORPHISM LOGIN CARD + SCANNER FRAME
========================================== */
.ul-login-stage{
  max-width:540px;
  margin:0 auto 22px;
  perspective:1300px;
}
.ul-login-card-wrap{
  position:relative;
  border-radius:22px;
  padding:2px;
  background:linear-gradient(135deg, rgba(0,255,136,0.62), rgba(6,78,50,0.3) 45%, rgba(0,255,136,0.18) 70%, rgba(92,255,179,0.65));
  background-size:240% 240%;
  box-shadow:
    0 28px 70px rgba(0,0,0,0.82),
    0 0 42px rgba(0,255,136,0.14);
  transform:rotateX(var(--card-rx,0deg)) rotateY(var(--card-ry,0deg));
  transition:transform .24s ease-out, box-shadow .3s ease;
  animation:ulCardEntrance .68s cubic-bezier(.16,1,.3,1) both, ulBorderFlow 8s ease infinite;
  will-change:transform,background-position;
}
.ul-login-card-wrap:hover{
  box-shadow:
    0 32px 78px rgba(0,0,0,0.88),
    0 0 54px rgba(0,255,136,0.22);
}
.ul-login-card-wrap.is-scanning{
  box-shadow:
    0 30px 76px rgba(0,0,0,0.9),
    0 0 60px rgba(0,255,136,0.36);
}

.ul-login-card{
  position:relative;
  border-radius:20px;
  padding:24px 22px 22px;
  background:
    linear-gradient(160deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.01) 34%, transparent 65%),
    var(--cyber-glass);
  backdrop-filter:blur(18px) saturate(145%);
  -webkit-backdrop-filter:blur(18px) saturate(145%);
  overflow:hidden;
}

/* Decorative Scanner Beam & Corners (Visual Only) */
.ul-scan-beam{
  position:absolute;
  left:0;
  right:0;
  top:-12%;
  height:56px;
  background:linear-gradient(to bottom, transparent, rgba(0,255,136,0.11), rgba(0,255,136,0.32), transparent);
  border-bottom:1.5px solid rgba(0,255,136,0.55);
  box-shadow:0 4px 18px rgba(0,255,136,0.22);
  pointer-events:none;
  opacity:.52;
  animation:ulScanSweep 5.6s ease-in-out infinite;
  will-change:transform,opacity;
}
.ul-login-card-wrap.is-scanning .ul-scan-beam{
  opacity:.95;
  animation-duration:1.5s;
}

.ul-corner{
  position:absolute;
  width:18px;
  height:18px;
  pointer-events:none;
  border-color:var(--cyber-neon);
  opacity:.72;
  transition:opacity .25s, transform .25s;
}
.ul-corner-tl{top:10px;left:10px;border-top:2px solid;border-left:2px solid;border-top-left-radius:6px}
.ul-corner-tr{top:10px;right:10px;border-top:2px solid;border-right:2px solid;border-top-right-radius:6px}
.ul-corner-bl{bottom:10px;left:10px;border-bottom:2px solid;border-left:2px solid;border-bottom-left-radius:6px}
.ul-corner-br{bottom:10px;right:10px;border-bottom:2px solid;border-right:2px solid;border-bottom-right-radius:6px}
.ul-login-card-wrap:hover .ul-corner{opacity:1}

.ul-card-status-bar{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:8px;
  flex-wrap:wrap;
  margin-bottom:14px;
  padding-bottom:10px;
  border-bottom:1px solid rgba(0,255,136,0.14);
  font-size:11px;
  font-weight:700;
  letter-spacing:.6px;
  color:var(--cyber-muted);
  text-transform:uppercase;
}
.ul-card-status-chip{
  display:inline-flex;
  align-items:center;
  gap:6px;
  color:var(--cyber-neon-bright);
}

/* Role Switcher Tabs */
.ul-role-tabs{
  display:grid;
  grid-template-columns:1fr 1fr;
  gap:8px;
  padding:5px;
  border-radius:14px;
  background:rgba(2,8,5,0.75);
  border:1px solid rgba(0,255,136,0.18);
  margin-bottom:18px;
}
.ul-role-tab{
  position:relative;
  min-height:48px;
  margin:0;
  padding:10px 12px;
  border-radius:10px;
  background:transparent;
  color:var(--cyber-muted);
  border:1px solid transparent;
  font-size:13.5px;
  font-weight:700;
  letter-spacing:.25px;
  transition:color .22s, background .22s, border-color .22s, box-shadow .22s, transform .15s;
}
.ul-role-tab:hover{
  color:var(--cyber-text);
  background:rgba(0,255,136,0.06);
}
.ul-role-tab.active{
  color:#03150b;
  background:linear-gradient(135deg, #00e67a, #39ff9e);
  border-color:rgba(255,255,255,0.35);
  box-shadow:0 6px 20px rgba(0,255,136,0.28);
}

.ul-role-pane{
  animation:ulPaneFade .28s cubic-bezier(.22,1,.36,1) both;
}
.ul-pane-title{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:8px;
  margin:0 0 4px;
  font-size:18px;
  font-weight:800;
  color:var(--cyber-text);
}
.ul-pane-sub{
  margin:0 0 14px;
  font-size:12.5px;
  color:var(--cyber-muted);
}

/* ==========================================
   FLOATING LABEL CYBER INPUTS
========================================== */
.ul-field{
  position:relative;
  margin:14px 0 16px;
}
.ul-input{
  width:100%;
  min-height:54px;
  padding:20px 52px 8px 14px;
  margin:0;
  background:rgba(3,10,7,0.88);
  color:var(--cyber-text);
  border:1px solid rgba(0,255,136,0.24);
  border-radius:12px;
  font:inherit;
  font-size:15px;
  outline:none;
  transition:border-color .22s, background .22s, box-shadow .22s;
}
.ul-input.no-eye{padding-right:14px}
.ul-input:hover{
  border-color:rgba(0,255,136,0.44);
}
.ul-input:focus{
  background:rgba(4,14,9,0.96);
  border-color:var(--cyber-neon);
  box-shadow:0 0 0 3px rgba(0,255,136,0.14), 0 0 20px rgba(0,255,136,0.12);
}
.ul-label{
  position:absolute;
  left:14px;
  top:50%;
  transform:translateY(-50%);
  margin:0;
  color:var(--cyber-muted);
  font-size:14px;
  font-weight:600;
  pointer-events:none;
  transition:top .18s ease, transform .18s ease, font-size .18s ease, color .18s ease;
}
.ul-input:focus + .ul-label,
.ul-input:not(:placeholder-shown) + .ul-label,
.ul-field.has-value .ul-label{
  top:9px;
  transform:translateY(0);
  font-size:10.5px;
  letter-spacing:.55px;
  text-transform:uppercase;
  color:var(--cyber-neon-bright);
}
.ul-focus-bar{
  position:absolute;
  left:12px;
  right:12px;
  bottom:0;
  height:2px;
  border-radius:999px;
  background:linear-gradient(90deg, transparent, var(--cyber-neon), transparent);
  transform:scaleX(0);
  transition:transform .24s cubic-bezier(.22,1,.36,1);
  pointer-events:none;
}
.ul-input:focus ~ .ul-focus-bar{
  transform:scaleX(1);
}

.ul-eye-btn{
  position:absolute;
  right:2px;
  top:50%;
  transform:translateY(-50%);
  width:48px;
  height:48px;
  min-width:48px;
  min-height:48px;
  padding:0;
  margin:0;
  border-radius:10px;
  background:transparent;
  color:var(--cyber-muted);
  border:0;
  transition:color .18s, background .18s;
}
.ul-eye-btn:hover{
  color:var(--cyber-neon-bright);
  background:rgba(0,255,136,0.08);
}

/* ==========================================
   CYBER BUTTONS (IDLE / HOVER / PRESS / LOAD / SUCCESS / ERROR)
========================================== */
.ul-cyber-btn{
  position:relative;
  overflow:hidden;
  width:100%;
  min-height:50px;
  margin:6px 0 4px;
  padding:12px 18px;
  border:1px solid rgba(110,255,184,0.45);
  border-radius:12px;
  background:linear-gradient(135deg, #00cf6d 0%, #00ff88 55%, #19e68c 100%);
  color:#02160c;
  font-size:14.5px;
  font-weight:900;
  letter-spacing:.7px;
  text-transform:uppercase;
  box-shadow:0 8px 26px rgba(0,255,136,0.24), inset 0 1px 0 rgba(255,255,255,0.45);
  transition:transform .16s cubic-bezier(.22,1,.36,1), box-shadow .22s ease, filter .22s ease, background .25s ease;
}
.ul-cyber-btn::before{
  content:"";
  position:absolute;
  top:0;
  left:-120%;
  width:65%;
  height:100%;
  background:linear-gradient(105deg, transparent, rgba(255,255,255,0.46), transparent);
  transform:skewX(-20deg);
  transition:left .55s ease;
  pointer-events:none;
}
.ul-cyber-btn:hover:not(:disabled){
  transform:translateY(-2px);
  box-shadow:0 12px 34px rgba(0,255,136,0.38), inset 0 1px 0 rgba(255,255,255,0.55);
  filter:brightness(1.05);
}
.ul-cyber-btn:hover:not(:disabled)::before{
  left:150%;
}
.ul-cyber-btn:active:not(:disabled){
  transform:scale(0.975) translateY(1px);
  box-shadow:0 4px 14px rgba(0,255,136,0.22);
}
.ul-cyber-btn.is-loading{
  cursor:wait;
  opacity:1;
  background:linear-gradient(135deg, #063d26, #0a5938);
  color:var(--cyber-neon-bright);
  border-color:var(--cyber-neon);
  box-shadow:0 0 26px rgba(0,255,136,0.26);
}
.ul-cyber-btn.is-success{
  background:linear-gradient(135deg, #00e67a, #6effb8);
  color:#02160c;
  box-shadow:0 0 34px rgba(0,255,136,0.5);
}
.ul-cyber-btn.is-error{
  animation:ulShake .38s ease;
}

.ul-btn-spinner{
  width:17px;
  height:17px;
  border-radius:50%;
  border:2.2px solid rgba(0,255,136,0.25);
  border-top-color:var(--cyber-neon);
  animation:ulSpinCW .75s linear infinite;
  display:none;
  flex-shrink:0;
}
.ul-cyber-btn.is-loading .ul-btn-spinner{
  display:inline-block;
}

.ul-ripple-wave{
  position:absolute;
  border-radius:50%;
  transform:scale(0);
  background:rgba(255,255,255,0.45);
  animation:ulRipple .55s ease-out forwards;
  pointer-events:none;
}

/* Auth Feedback Messages (Never color alone — always icon + text) */
.ul-auth-msg{
  min-height:22px;
  margin:10px 0 0;
  font-size:13px;
  font-weight:600;
  line-height:1.4;
  white-space:pre-wrap;
  display:flex;
  align-items:flex-start;
  gap:8px;
}
.ul-auth-msg:empty{display:none}
.ul-auth-msg.is-loading{
  padding:9px 11px;
  border-radius:10px;
  background:rgba(0,255,136,0.08);
  border:1px solid rgba(0,255,136,0.28);
  color:var(--cyber-neon-bright);
}
.ul-auth-msg.is-error{
  padding:9px 11px;
  border-radius:10px;
  background:rgba(255,77,109,0.12);
  border:1px solid rgba(255,77,109,0.42);
  color:#ffb3c1;
  animation:ulShake .34s ease;
}
.ul-auth-msg.is-success{
  padding:9px 11px;
  border-radius:10px;
  background:rgba(0,255,136,0.14);
  border:1px solid rgba(0,255,136,0.52);
  color:#b6ffe0;
}

/* ==========================================
   QUICK ACTIONS & PUBLIC PORTAL CYBER HARMONY
========================================== */
.ul-divider{
  border:0;
  height:1px;
  background:linear-gradient(90deg, transparent, rgba(0,255,136,0.25), transparent);
  margin:18px 0 14px;
}
.ul-quick-actions{
  display:grid;
  grid-template-columns:repeat(auto-fit, minmax(150px, 1fr));
  gap:10px;
}
.ul-quick-card{
  background:rgba(4,12,8,0.72);
  border:1px solid rgba(0,255,136,0.18);
  border-radius:13px;
  padding:12px;
  display:flex;
  flex-direction:column;
  justify-content:space-between;
  gap:8px;
  transition:border-color .2s, transform .18s, background .2s;
}
.ul-quick-card:hover{
  border-color:rgba(0,255,136,0.42);
  background:rgba(6,19,13,0.86);
  transform:translateY(-2px);
}
.ul-quick-card h3{
  margin:0;
  font-size:13.5px;
  color:var(--cyber-text);
}
.ul-quick-card p{
  margin:0;
  font-size:12px;
  line-height:1.4;
}
.ul-quick-card button,
.ul-quick-card .btn{
  width:100%;
  min-height:48px;
  margin:0;
  border-radius:9px;
}

/* Harmonize public portal sections under #publicWrap */
#publicWrap .panel:not(#login){
  background:var(--cyber-glass);
  backdrop-filter:blur(14px);
  -webkit-backdrop-filter:blur(14px);
  border:1px solid var(--cyber-border);
  border-radius:18px;
  box-shadow:0 16px 46px rgba(0,0,0,0.62);
}
#publicWrap .panel h2,#publicWrap .panel h3,#publicWrap .panel h4{
  color:var(--cyber-text);
}
#publicWrap .item{
  background:rgba(4,11,7,0.82);
  border-color:rgba(0,255,136,0.18);
}
#publicWrap .app-card{
  background:linear-gradient(180deg, rgba(8,22,15,0.88), rgba(4,11,8,0.92));
  border-color:rgba(0,255,136,0.22);
}
#publicWrap .app-icon{
  background:#041009;
  border-color:rgba(0,255,136,0.34);
}
#publicWrap input:not(.ul-input),#publicWrap select,#publicWrap textarea{
  background:#040c08;
  border-color:rgba(0,255,136,0.24);
}
#publicWrap input:not(.ul-input):focus,#publicWrap select:focus,#publicWrap textarea:focus{
  outline:none;
  border-color:var(--cyber-neon);
  box-shadow:0 0 0 2px rgba(0,255,136,0.16);
}
#publicWrap .pkg-card{
  background:#05100a;
  border-color:rgba(0,255,136,0.2);
}
#publicWrap .pkg-card.selected{
  border-color:var(--cyber-neon);
  background:#082216;
}
#publicWrap .method-btn{
  background:#091a12;
  border-color:rgba(0,255,136,0.22);
}
#publicWrap .method-btn.selected{
  background:#064e32;
  border-color:var(--cyber-neon);
}

/* ==========================================
   KEYFRAMES
========================================== */
@keyframes ulGridFlow{
  0%{background-position:0 0, 0 0}
  100%{background-position:0 48px, 0 48px}
}
@keyframes ulOrbFloat{
  0%{transform:translate3d(0,0,0) scale(1);opacity:.72}
  100%{transform:translate3d(26px,18px,0) scale(1.12);opacity:1}
}
@keyframes ulPulseGlow{
  0%,100%{opacity:.55}
  50%{opacity:1}
}
@keyframes ulSlowRotate{
  from{transform:rotate(0deg)}
  to{transform:rotate(360deg)}
}
@keyframes ulStreamFall{
  0%{transform:translateY(-20vh);opacity:0}
  15%{opacity:.85}
  85%{opacity:.6}
  100%{transform:translateY(145vh);opacity:0}
}
@keyframes ulStreamDiag{
  0%{transform:rotate(24deg) translateY(-30vh);opacity:0}
  18%{opacity:.65}
  82%{opacity:.45}
  100%{transform:rotate(24deg) translateY(145vh);opacity:0}
}
@keyframes ulStreamDiag2{
  0%{transform:rotate(-22deg) translateY(-30vh);opacity:0}
  18%{opacity:.6}
  82%{opacity:.42}
  100%{transform:rotate(-22deg) translateY(145vh);opacity:0}
}
@keyframes ulSpinCW{
  from{transform:rotate(0deg)}
  to{transform:rotate(360deg)}
}
@keyframes ulSpinCCW{
  from{transform:rotate(360deg)}
  to{transform:rotate(0deg)}
}
@keyframes ulLogoFloat{
  0%,100%{transform:translateY(0px) rotateX(var(--logo-rx,0deg)) rotateY(var(--logo-ry,0deg))}
  50%{transform:translateY(-6px) rotateX(var(--logo-rx,0deg)) rotateY(var(--logo-ry,0deg))}
}
@keyframes ulHoloSweep{
  0%,62%{left:-90%}
  100%{left:155%}
}
@keyframes ulTextShine{
  0%{background-position:0% center}
  100%{background-position:220% center}
}
@keyframes ulSubtleGlitch{
  0%,94%,100%{transform:translate(0,0);filter:none}
  95%{transform:translate(-1.5px,0);filter:drop-shadow(2px 0 0 rgba(0,255,136,0.6))}
  96%{transform:translate(1.5px,0);filter:drop-shadow(-2px 0 0 rgba(0,210,120,0.6))}
  97%{transform:translate(0,0);filter:none}
}
@keyframes ulCardEntrance{
  0%{opacity:0;transform:translateY(22px) scale(0.965)}
  100%{opacity:1;transform:translateY(0) scale(1)}
}
@keyframes ulBorderFlow{
  0%,100%{background-position:0% 50%}
  50%{background-position:100% 50%}
}
@keyframes ulScanSweep{
  0%{transform:translateY(-10%);opacity:0}
  15%{opacity:.65}
  85%{opacity:.55}
  100%{transform:translateY(520px);opacity:0}
}
@keyframes ulPaneFade{
  0%{opacity:0;transform:translateY(8px)}
  100%{opacity:1;transform:translateY(0)}
}
@keyframes ulViewReveal{
  0%{opacity:0;transform:scale(0.985)}
  100%{opacity:1;transform:scale(1)}
}
@keyframes ulDotBlink{
  0%,100%{opacity:1;transform:scale(1)}
  50%{opacity:.45;transform:scale(0.8)}
}
@keyframes ulShake{
  0%,100%{transform:translateX(0)}
  20%{transform:translateX(-6px)}
  40%{transform:translateX(5px)}
  60%{transform:translateX(-4px)}
  80%{transform:translateX(3px)}
}
@keyframes ulRipple{
  to{transform:scale(4);opacity:0}
}

/* ==========================================
   RESPONSIVE & LOW-MOTION / ACCESSIBILITY
========================================== */
@media(max-width:640px){
  .public-wrap{padding:12px 10px 28px}
  .ul-logo-stage{width:112px;height:112px;margin-bottom:10px}
  .ul-logo-3d{width:82px;height:82px;border-radius:20px}
  .ul-logo-svg{width:60px;height:60px}
  .ul-login-card{padding:18px 14px 16px}
  .ul-role-tab{font-size:13px;padding:8px}
  .ul-quick-actions{grid-template-columns:1fr}
  .ul-ambient-orb-1{width:260px;height:260px;left:calc(50% - 130px)}
  .ul-ambient-orb-2{width:220px;height:220px}
  .ul-geo-pattern{width:460px;height:460px;margin-left:-230px;margin-top:-230px}
  .ul-login-card{backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
}
@media(max-width:360px){
  .ul-brand-title{font-size:23px;letter-spacing:2px}
  .ul-telemetry-pill{font-size:10px;padding:5px 9px}
}

@media (prefers-reduced-motion: reduce){
  .ul-ambient-orb,.ul-cyber-grid,.ul-cyber-grid-pulse,.ul-geo-pattern,
  .ul-stream,.ul-holo-ring,.ul-holo-radar,.ul-logo-3d,.ul-logo-3d::after,
  .ul-brand-title,.ul-login-card-wrap,.ul-scan-beam,.ul-pulse-dot,
  .ul-role-pane,.ul-view-enter{
    animation:none!important;
    transition:none!important;
  }
  .ul-scan-beam{display:none!important}
}

body.ul-low-motion .ul-ambient-orb,
body.ul-low-motion .ul-cyber-grid,
body.ul-low-motion .ul-cyber-grid-pulse,
body.ul-low-motion .ul-geo-pattern,
body.ul-low-motion .ul-stream,
body.ul-low-motion .ul-holo-ring,
body.ul-low-motion .ul-holo-radar,
body.ul-low-motion .ul-logo-3d,
body.ul-low-motion .ul-logo-3d::after,
body.ul-low-motion .ul-brand-title,
body.ul-low-motion .ul-login-card-wrap,
body.ul-low-motion .ul-scan-beam{
  animation:none!important;
}
body.ul-low-motion .ul-scan-beam{display:none!important}
`;

export const LOGIN_BACKGROUND_HTML = `
<div id="ulCyberBg" class="ul-cyber-bg" aria-hidden="true">
  <div class="ul-ambient-orb ul-ambient-orb-1"></div>
  <div class="ul-ambient-orb ul-ambient-orb-2"></div>
  <div class="ul-cyber-grid-wrap">
    <div class="ul-cyber-grid" id="ulCyberGrid"></div>
    <div class="ul-cyber-grid-pulse"></div>
  </div>
  <svg class="ul-geo-pattern" viewBox="0 0 400 400" fill="none">
    <polygon points="200,20 356,110 356,290 200,380 44,290 44,110" stroke="#00ff88" stroke-width="1"/>
    <polygon points="200,56 325,128 325,272 200,344 75,272 75,128" stroke="#00ff88" stroke-width="0.9" stroke-dasharray="6 8"/>
    <circle cx="200" cy="200" r="118" stroke="#00ff88" stroke-width="0.8" stroke-dasharray="3 9"/>
    <line x1="200" y1="20" x2="200" y2="380" stroke="#00ff88" stroke-width="0.6"/>
    <line x1="44" y1="110" x2="356" y2="290" stroke="#00ff88" stroke-width="0.6"/>
    <line x1="356" y1="110" x2="44" y2="290" stroke="#00ff88" stroke-width="0.6"/>
  </svg>
  <div class="ul-streams">
    <div class="ul-stream ul-stream-1"></div>
    <div class="ul-stream ul-stream-2"></div>
    <div class="ul-stream ul-stream-3"></div>
    <div class="ul-stream ul-stream-4"></div>
    <div class="ul-stream ul-stream-diag"></div>
    <div class="ul-stream ul-stream-diag-2"></div>
  </div>
  <canvas id="ulCyberCanvas"></canvas>
</div>
`;

export const LOGIN_HERO_AND_CARD_HTML = `
  <div class="ul-topbar-strip">
    <div class="ul-telemetry-pill">
      <span class="ul-pulse-dot" aria-hidden="true"></span>
      <span>SECURE PORTAL INTERFACE</span>
    </div>
    <button id="ulMotionToggle" type="button" class="ul-motion-btn" onclick="toggleCyberMotion()" aria-pressed="false">Animations: Full</button>
  </div>

  <header class="ul-hero-header">
    <div class="ul-logo-stage" id="ulLogoStage" aria-hidden="true">
      <div class="ul-holo-ring ul-holo-ring-1"></div>
      <div class="ul-holo-ring ul-holo-ring-2"></div>
      <div class="ul-holo-radar"></div>
      <div class="ul-logo-3d" id="ulLogo3d">
        <svg class="ul-logo-svg" viewBox="0 0 128 128" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="ulShieldGrad" x1="20" y1="16" x2="108" y2="112" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#6effb8"/>
              <stop offset="55%" stop-color="#00ff88"/>
              <stop offset="100%" stop-color="#068a54"/>
            </linearGradient>
            <linearGradient id="ulBoltGrad" x1="36" y1="12" x2="88" y2="114" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#e8fff3"/>
              <stop offset="45%" stop-color="#00ff88"/>
              <stop offset="100%" stop-color="#056d42"/>
            </linearGradient>
          </defs>
          <path d="M64 14L24 30V62C24 89 41 108 64 116C87 108 104 89 104 62V30L64 14Z" stroke="url(#ulShieldGrad)" stroke-width="4" fill="rgba(0,255,136,0.06)"/>
          <path d="M64 23L32 36V62C32 84 46 99 64 106C82 99 96 84 96 62V36L64 23Z" stroke="#00ff88" stroke-opacity="0.55" stroke-width="2"/>
          <line x1="64" y1="23" x2="64" y2="106" stroke="#00ff88" stroke-opacity="0.45" stroke-width="1.6"/>
          <line x1="32" y1="45" x2="96" y2="78" stroke="#00ff88" stroke-opacity="0.4" stroke-width="1.6"/>
          <line x1="96" y1="45" x2="32" y2="78" stroke="#00ff88" stroke-opacity="0.4" stroke-width="1.6"/>
          <circle cx="64" cy="36" r="3.2" fill="#5cffb3"/>
          <circle cx="44" cy="52" r="2.8" fill="#00ff88"/>
          <circle cx="84" cy="52" r="2.8" fill="#00ff88"/>
          <circle cx="46" cy="80" r="2.8" fill="#00ff88"/>
          <circle cx="82" cy="80" r="2.8" fill="#00ff88"/>
          <circle cx="64" cy="94" r="3.2" fill="#5cffb3"/>
          <path d="M92 10L41 67H61L39 116L89 57H68L92 10Z" fill="url(#ulBoltGrad)" stroke="#d9ffec" stroke-width="2.5" stroke-linejoin="round"/>
        </svg>
      </div>
    </div>
    <h1 class="ul-brand-title">ULTRA LOADER</h1>
    <p class="ul-brand-sub">Online License Activation, AI Payment Verification &amp; Official App Releases</p>
  </header>

  <!-- 1. CYBER GLASSMORPHISM ADMIN & SUBADMIN LOGIN CARD -->
  <section id="login" class="ul-login-stage" aria-label="Control Center Authentication">
    <div id="ulLoginCardWrap" class="ul-login-card-wrap">
      <div class="ul-login-card">
        <div class="ul-scan-beam" aria-hidden="true"></div>
        <span class="ul-corner ul-corner-tl" aria-hidden="true"></span>
        <span class="ul-corner ul-corner-tr" aria-hidden="true"></span>
        <span class="ul-corner ul-corner-bl" aria-hidden="true"></span>
        <span class="ul-corner ul-corner-br" aria-hidden="true"></span>

        <div class="ul-card-status-bar">
          <span class="ul-card-status-chip" id="ulPortalStatusChip">
            <span class="ul-pulse-dot" aria-hidden="true"></span>
            <span id="ulPortalStatusText">AUTH GATEWAY READY</span>
          </span>
          <span id="ulRoleBadge">ROLE: ADMIN</span>
        </div>

        <div class="ul-role-tabs" role="tablist" aria-label="Login role selector">
          <button id="tabAdminLogin" type="button" role="tab" aria-selected="true" aria-controls="adminLoginPane" class="ul-role-tab active" onclick="switchLoginRole('admin')">Admin Login</button>
          <button id="tabSubadminLogin" type="button" role="tab" aria-selected="false" aria-controls="subadminLoginPane" class="ul-role-tab" onclick="switchLoginRole('subadmin')">Subadmin Login</button>
        </div>

        <!-- ADMIN LOGIN PANE -->
        <div id="adminLoginPane" class="ul-role-pane" role="tabpanel" aria-labelledby="tabAdminLogin">
          <h2 class="ul-pane-title">Admin Login</h2>
          <p class="ul-pane-sub">Main administrator access for keys, packages, payments &amp; system controls.</p>
          <div class="ul-field">
            <input id="apass" class="ul-input" type="password" placeholder=" " autocomplete="current-password" enterkeyhint="go">
            <label class="ul-label" for="apass">Admin Password</label>
            <button type="button" class="ul-eye-btn" aria-label="Show admin password" aria-pressed="false" onclick="toggleCyberPassword('apass', this)">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
            <span class="ul-focus-bar" aria-hidden="true"></span>
          </div>
          <button id="adminLoginBtn" type="button" class="ul-cyber-btn" onclick="adminLogin()">
            <span class="ul-btn-spinner" aria-hidden="true"></span>
            <span class="ul-btn-label">Sign in as Admin</span>
          </button>
          <p id="loginmsg" class="ul-auth-msg msg" role="status" aria-live="polite"></p>
        </div>

        <!-- SUBADMIN LOGIN PANE -->
        <div id="subadminLoginPane" class="ul-role-pane hidden" role="tabpanel" aria-labelledby="tabSubadminLogin">
          <h3 class="ul-pane-title">Subadmin Login</h3>
          <p class="ul-pane-sub">Authorized Sub Admin access for wallet balance, forms &amp; key generation.</p>
          <div class="ul-field">
            <input id="suser" class="ul-input no-eye" type="text" placeholder=" " autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next">
            <label class="ul-label" for="suser">Subadmin Username</label>
            <span class="ul-focus-bar" aria-hidden="true"></span>
          </div>
          <div class="ul-field">
            <input id="spass" class="ul-input" type="password" placeholder=" " autocomplete="current-password" enterkeyhint="go">
            <label class="ul-label" for="spass">Subadmin Password</label>
            <button type="button" class="ul-eye-btn" aria-label="Show subadmin password" aria-pressed="false" onclick="toggleCyberPassword('spass', this)">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
            <span class="ul-focus-bar" aria-hidden="true"></span>
          </div>
          <button id="subLoginBtn" type="button" class="ul-cyber-btn" onclick="subLogin()">
            <span class="ul-btn-spinner" aria-hidden="true"></span>
            <span class="ul-btn-label">Subadmin Sign in</span>
          </button>
          <p id="subloginmsg" class="ul-auth-msg msg" role="status" aria-live="polite"></p>
        </div>

        <hr class="ul-divider">

        <div class="ul-quick-actions">
          <div class="ul-quick-card">
            <h3>Buy Activation Key</h3>
            <p class="muted">Instant UPI / QR order &amp; AI screenshot verification. No login required.</p>
            <button id="openPublicBuyBtn" type="button" class="green" onclick="openPublicBuy()">BUY ACTIVATION KEY</button>
          </div>
          <div class="ul-quick-card">
            <h3>Sub Admin Registration</h3>
            <p class="muted">Register as an authorized Sub Admin with WhatsApp OTP &amp; application PDF.</p>
            <button id="openSubadminSignupBtn" type="button" class="secondary" onclick="openSubadminSignupModal()">SUB ADMIN SIGNUP</button>
          </div>
          <div class="ul-quick-card">
            <h3>Support Community</h3>
            <p class="muted">Join our official WhatsApp group for activation or payment help.</p>
            <a id="loginJoinWaBtn" data-wa-group-link="1" class="btn wa-btn" href="https://chat.whatsapp.com/LuwhqlOricn7spjB7fPM6s?s=cl&p=a&iam=2" target="_blank" rel="noopener"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.46 1.33 4.97L2 22l5.25-1.38a9.87 9.87 0 0 0 4.79 1.23h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.84 9.84 0 0 0 12.04 2m5.81 14.08c-.25.7-1.45 1.34-2.01 1.41-.51.07-1.15.1-1.85-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.29-5.06-4.49-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.48.27-.3.59-.38.79-.38.2 0 .4 0 .57.01.18.01.43-.07.67.51.25.6.84 2.07.92 2.22.07.15.12.33.02.53-.1.2-.15.33-.3.5-.15.17-.31.38-.45.51-.15.15-.3.31-.13.61.18.3.78 1.29 1.68 2.09 1.15 1.03 2.13 1.35 2.43 1.5.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.72.81 2.01.96.3.15.49.22.56.34.07.13.07.72-.18 1.42Z"/></svg> Join WhatsApp Group</a>
          </div>
        </div>
      </div>
    </div>
  </section>
`;

export const LOGIN_ANIMATION_JS = `
// ==========================================
// CYBER LOGIN ANIMATIONS, PARALLAX & PARTICLES
// ==========================================
let cyberParticleRaf = 0;
let cyberParticlesActive = false;
let cyberParallaxRaf = 0;
let cyberMotionLow = false;
let cyberListenersBound = false;

function isReducedMotionPreferred(){
  try{
    if(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
  }catch{}
  return cyberMotionLow;
}

function updateMotionButtonUi(){
  const btn = $("ulMotionToggle");
  const low = isReducedMotionPreferred();
  document.body.classList.toggle("ul-low-motion", low);
  if(btn){
    btn.textContent = low ? "Animations: Reduced" : "Animations: Full";
    btn.setAttribute("aria-pressed", low ? "true" : "false");
  }
}

function toggleCyberMotion(){
  cyberMotionLow = !cyberMotionLow;
  try{ localStorage.setItem("ul_low_motion", cyberMotionLow ? "1" : "0"); }catch{}
  updateMotionButtonUi();
  if(isReducedMotionPreferred()){
    stopCyberParticles();
  }else if(!role){
    startCyberParticles();
  }
}

function switchLoginRole(nextRole){
  const isSub = nextRole === "subadmin";
  const adminPane = $("adminLoginPane");
  const subPane = $("subadminLoginPane");
  const tabAdmin = $("tabAdminLogin");
  const tabSub = $("tabSubadminLogin");
  const roleBadge = $("ulRoleBadge");
  if(adminPane) adminPane.classList.toggle("hidden", isSub);
  if(subPane) subPane.classList.toggle("hidden", !isSub);
  if(tabAdmin){
    tabAdmin.classList.toggle("active", !isSub);
    tabAdmin.setAttribute("aria-selected", !isSub ? "true" : "false");
  }
  if(tabSub){
    tabSub.classList.toggle("active", isSub);
    tabSub.setAttribute("aria-selected", isSub ? "true" : "false");
  }
  if(roleBadge) roleBadge.textContent = isSub ? "ROLE: SUBADMIN" : "ROLE: ADMIN";
  try{
    if(history && history.replaceState){
      history.replaceState(null, "", isSub ? "#subadmin-login" : "#admin-login");
    }
  }catch{}
}

function toggleCyberPassword(inputId, btn){
  const inp = $(inputId);
  if(!inp) return;
  const show = inp.type === "password";
  inp.type = show ? "text" : "password";
  if(btn){
    btn.setAttribute("aria-pressed", show ? "true" : "false");
    btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
    btn.innerHTML = show
      ? "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><path d='M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94'/><path d='M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19'/><line x1='1' y1='1' x2='23' y2='23'/></svg>"
      : "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><path d='M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z'/><circle cx='12' cy='12' r='3'/></svg>";
  }
}

function syncCyberFieldState(inp){
  if(!inp || !inp.parentElement) return;
  inp.parentElement.classList.toggle("has-value", String(inp.value || "").length > 0);
}

function setAuthBtnState(btn, state, text){
  if(!btn) return;
  btn.classList.remove("is-loading", "is-success", "is-error");
  if(state === "loading"){
    btn.disabled = true;
    btn.classList.add("is-loading");
  }else if(state === "success"){
    btn.disabled = true;
    btn.classList.add("is-success");
  }else if(state === "error"){
    btn.disabled = false;
    btn.classList.add("is-error");
  }else{
    btn.disabled = false;
  }
  const lbl = btn.querySelector(".ul-btn-label");
  if(lbl && text) lbl.textContent = text;
}

function setAuthMsgState(el, state, text){
  if(!el) return;
  el.classList.remove("is-loading", "is-error", "is-success");
  if(!text){
    el.innerHTML = "";
    return;
  }
  if(state) el.classList.add("is-" + state);
  let iconSvg = "";
  if(state === "error"){
    iconSvg = "<svg width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' style='flex-shrink:0;margin-top:2px' aria-hidden='true'><circle cx='12' cy='12' r='10'/><line x1='12' y1='8' x2='12' y2='12'/><line x1='12' y1='16' x2='12.01' y2='16'/></svg>";
  }else if(state === "success"){
    iconSvg = "<svg width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' style='flex-shrink:0;margin-top:2px' aria-hidden='true'><path d='M22 11.08V12a10 10 0 1 1-5.93-9.14'/><polyline points='22 4 12 14.01 9 11.01'/></svg>";
  }else if(state === "loading"){
    iconSvg = "<svg width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' style='flex-shrink:0;margin-top:2px' aria-hidden='true'><circle cx='12' cy='12' r='10' stroke-dasharray='40 20'/></svg>";
  }
  el.innerHTML = iconSvg + "<span>" + esc(text) + "</span>";
}

function setPortalScanningState(active, statusText){
  const wrap = $("ulLoginCardWrap");
  const chip = $("ulPortalStatusText");
  if(wrap) wrap.classList.toggle("is-scanning", !!active);
  if(chip && statusText) chip.textContent = statusText;
}

function spawnCyberRipple(btn, ev){
  if(!btn || isReducedMotionPreferred()) return;
  const rect = btn.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  const wave = document.createElement("span");
  wave.className = "ul-ripple-wave";
  wave.style.width = size + "px";
  wave.style.height = size + "px";
  const cx = ev && ev.clientX ? (ev.clientX - rect.left) : (rect.width / 2);
  const cy = ev && ev.clientY ? (ev.clientY - rect.top) : (rect.height / 2);
  wave.style.left = (cx - size / 2) + "px";
  wave.style.top = (cy - size / 2) + "px";
  btn.appendChild(wave);
  setTimeout(function(){ if(wave.parentNode) wave.remove(); }, 600);
}

function stopCyberParticles(){
  cyberParticlesActive = false;
  if(cyberParticleRaf){
    cancelAnimationFrame(cyberParticleRaf);
    cyberParticleRaf = 0;
  }
}

function startCyberParticles(){
  stopCyberParticles();
  if(isReducedMotionPreferred() || role || document.hidden) return;
  const canvas = $("ulCyberCanvas");
  if(!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  if(!ctx) return;

  const isNarrow = window.innerWidth <= 680;
  const count = isNarrow ? 16 : 34;
  let w = 0, h = 0, dpr = 1;

  function resize(){
    dpr = Math.min(window.devicePixelRatio || 1, isNarrow ? 1.5 : 2);
    w = window.innerWidth || 360;
    h = window.innerHeight || 640;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();

  const pts = [];
  for(let i = 0; i < count; i++){
    pts.push({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.38,
      vy: -0.15 - Math.random() * 0.35,
      r: 1.1 + Math.random() * 2.1,
      a: 0.25 + Math.random() * 0.55
    });
  }

  cyberParticlesActive = true;
  let lastResizeW = w;

  function frame(){
    if(!cyberParticlesActive || role || document.hidden || isReducedMotionPreferred()){
      cyberParticleRaf = 0;
      return;
    }
    if(Math.abs((window.innerWidth || w) - lastResizeW) > 24){
      resize();
      lastResizeW = w;
    }
    ctx.clearRect(0, 0, w, h);
    for(let i = 0; i < pts.length; i++){
      const p = pts[i];
      p.x += p.vx;
      p.y += p.vy;
      if(p.y < -12){ p.y = h + 10; p.x = Math.random() * w; }
      if(p.x < -12) p.x = w + 10;
      if(p.x > w + 12) p.x = -10;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,255,136," + p.a + ")";
      ctx.fill();

      if(!isNarrow){
        for(let j = i + 1; j < pts.length; j++){
          const q = pts[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist2 = dx * dx + dy * dy;
          if(dist2 < 12500){
            const lineAlpha = (1 - dist2 / 12500) * 0.14;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = "rgba(0,255,136," + lineAlpha.toFixed(3) + ")";
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      }
    }
    cyberParticleRaf = requestAnimationFrame(frame);
  }
  cyberParticleRaf = requestAnimationFrame(frame);
}

function initCyberLoginEffects(){
  try{ cyberMotionLow = localStorage.getItem("ul_low_motion") === "1"; }catch{}
  updateMotionButtonUi();

  ["apass","suser","spass"].forEach(function(id){
    const el = $(id);
    if(!el) return;
    syncCyberFieldState(el);
    if(!el.dataset.cyberBound){
      el.dataset.cyberBound = "1";
      el.addEventListener("input", function(){ syncCyberFieldState(el); });
      el.addEventListener("change", function(){ syncCyberFieldState(el); });
      el.addEventListener("keydown", function(ev){
        if(ev.key === "Enter"){
          if(id === "apass"){ ev.preventDefault(); adminLogin(); }
          else if(id === "suser"){ ev.preventDefault(); $("spass")?.focus(); }
          else if(id === "spass"){ ev.preventDefault(); subLogin(); }
        }
      });
    }
  });

  if(!cyberListenersBound){
    cyberListenersBound = true;
    document.querySelectorAll(".ul-cyber-btn").forEach(function(btn){
      btn.addEventListener("click", function(ev){ spawnCyberRipple(btn, ev); });
    });

    const isFinePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
    if(isFinePointer){
      document.addEventListener("pointermove", function(ev){
        if(role || isReducedMotionPreferred() || document.hidden) return;
        if(cyberParallaxRaf) return;
        cyberParallaxRaf = requestAnimationFrame(function(){
          cyberParallaxRaf = 0;
          const vw = window.innerWidth || 1200;
          const vh = window.innerHeight || 800;
          const nx = (ev.clientX / vw - 0.5) * 2;
          const ny = (ev.clientY / vh - 0.5) * 2;
          const cardWrap = $("ulLoginCardWrap");
          const logo3d = $("ulLogo3d");
          const grid = $("ulCyberGrid");
          if(cardWrap){
            cardWrap.style.setProperty("--card-rx", (-ny * 2.8).toFixed(2) + "deg");
            cardWrap.style.setProperty("--card-ry", (nx * 3.4).toFixed(2) + "deg");
          }
          if(logo3d){
            logo3d.style.setProperty("--logo-rx", (-ny * 7.5).toFixed(2) + "deg");
            logo3d.style.setProperty("--logo-ry", (nx * 9.5).toFixed(2) + "deg");
          }
          if(grid){
            grid.style.setProperty("--bg-px", (-nx * 10).toFixed(1) + "px");
            grid.style.setProperty("--bg-py", (-ny * 6).toFixed(1) + "px");
          }
        });
      }, { passive: true });
    }

    document.addEventListener("visibilitychange", function(){
      if(document.hidden){
        stopCyberParticles();
      }else if(!role && !isReducedMotionPreferred()){
        startCyberParticles();
      }
    });
  }

  if(location.hash === "#subadmin-login"){
    switchLoginRole("subadmin");
  }
  startCyberParticles();
}

function cleanupCyberLoginEffects(){
  stopCyberParticles();
  if(cyberParallaxRaf){
    cancelAnimationFrame(cyberParallaxRaf);
    cyberParallaxRaf = 0;
  }
}
`;
