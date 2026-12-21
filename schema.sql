CREATE TABLE IF NOT EXISTS activation_keys (
  key_hash TEXT PRIMARY KEY,
  key_hint TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  disabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  max_devices INTEGER NOT NULL DEFAULT 1,
  owner_id TEXT NOT NULL DEFAULT 'MAIN',
  purchase_id TEXT,
  paid_amount INTEGER NOT NULL DEFAULT 0,
  duration_minutes INTEGER NOT NULL DEFAULT 0,
  duration_days INTEGER NOT NULL DEFAULT 0,
  plan_id TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '',
  order_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  activated_at TEXT NOT NULL DEFAULT '',
  last_reset_at TEXT NOT NULL DEFAULT '',
  deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT NOT NULL DEFAULT '',
  deleted_by TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_activation_keys_created
ON activation_keys(created_at);

CREATE INDEX IF NOT EXISTS idx_keys_owner
ON activation_keys(owner_id);

CREATE INDEX IF NOT EXISTS idx_keys_deleted_status
ON activation_keys(deleted, status, created_at);

CREATE TABLE IF NOT EXISTS devices (
  device_id TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  created_at TEXT NOT NULL,
  device_name TEXT NOT NULL DEFAULT '',
  device_model TEXT NOT NULL DEFAULT '',
  os_version TEXT NOT NULL DEFAULT '',
  app_version TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (device_id, key_hash)
);

CREATE INDEX IF NOT EXISTS idx_devices_last_seen
ON devices(last_seen);

CREATE INDEX IF NOT EXISTS idx_devices_key
ON devices(key_hash);

CREATE INDEX IF NOT EXISTS idx_devices_device
ON devices(device_id);

CREATE TABLE IF NOT EXISTS pricing_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  duration_days INTEGER NOT NULL,
  duration_minutes INTEGER NOT NULL,
  price INTEGER NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'INR',
  deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT NOT NULL DEFAULT '',
  deleted_by TEXT NOT NULL DEFAULT '',
  is_default INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS package_history (
  id TEXT PRIMARY KEY,
  package_id TEXT NOT NULL,
  package_name TEXT NOT NULL,
  action TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'MAIN',
  price INTEGER NOT NULL DEFAULT 0,
  duration_days INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  active INTEGER NOT NULL DEFAULT 1,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_package_history_created
ON package_history(package_id, created_at);

CREATE TABLE IF NOT EXISTS payment_orders (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  device_id TEXT NOT NULL,
  customer_ref TEXT NOT NULL DEFAULT '',
  package_id TEXT NOT NULL,
  package_name_snapshot TEXT NOT NULL,
  duration_days_snapshot INTEGER NOT NULL,
  duration_minutes_snapshot INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  payment_method TEXT NOT NULL,
  recipient_upi TEXT NOT NULL DEFAULT '',
  recipient_name TEXT NOT NULL DEFAULT '',
  recipient_name_verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
  expected_amount INTEGER NOT NULL DEFAULT 0,
  unique_remark TEXT,
  payer_name_reference TEXT NOT NULL DEFAULT '',
  verification_mode TEXT NOT NULL DEFAULT 'UPI_ADMIN_CONFIRM',
  verification_status TEXT NOT NULL DEFAULT 'PENDING',
  payment_status TEXT NOT NULL DEFAULT 'Pending',
  activation_status TEXT NOT NULL DEFAULT 'Pending',
  verification_result TEXT NOT NULL DEFAULT 'NONE',
  verification_reasons TEXT NOT NULL DEFAULT '',
  verification_confidence INTEGER NOT NULL DEFAULT 0,
  manipulation_score INTEGER NOT NULL DEFAULT 0,
  ai_analysis_json TEXT NOT NULL DEFAULT '{}',
  payer_info TEXT NOT NULL DEFAULT '',
  client_signal TEXT NOT NULL DEFAULT 'NONE',
  client_signal_source TEXT NOT NULL DEFAULT '',
  client_signal_detail TEXT NOT NULL DEFAULT '',
  upi_txn_ref TEXT,
  transaction_id TEXT,
  utr TEXT,
  provider_reference TEXT NOT NULL DEFAULT '',
  payment_date TEXT NOT NULL DEFAULT '',
  payment_time TEXT NOT NULL DEFAULT '',
  payment_timestamp TEXT NOT NULL DEFAULT '',
  screenshot_id TEXT NOT NULL DEFAULT '',
  screenshot_uploaded_at TEXT NOT NULL DEFAULT '',
  payment_tracking_id TEXT,
  duplicate_screenshot_warning INTEGER NOT NULL DEFAULT 0,
  duplicate_screenshot_refs TEXT NOT NULL DEFAULT '',
  confirmed_by TEXT NOT NULL DEFAULT '',
  admin_note TEXT NOT NULL DEFAULT '',
  activation_key_id TEXT NOT NULL DEFAULT '',
  generated_key_hash TEXT NOT NULL DEFAULT '',
  generated_key_hint TEXT NOT NULL DEFAULT '',
  paid_at TEXT NOT NULL DEFAULT '',
  verified_at TEXT NOT NULL DEFAULT '',
  key_generated_at TEXT NOT NULL DEFAULT '',
  activated_at TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL DEFAULT '',
  cancelled_at TEXT NOT NULL DEFAULT '',
  deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT NOT NULL DEFAULT '',
  deleted_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_unique_remark
ON payment_orders(unique_remark)
WHERE unique_remark IS NOT NULL AND unique_remark <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_tx
ON payment_orders(upi_txn_ref)
WHERE upi_txn_ref IS NOT NULL AND upi_txn_ref <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_transaction_id
ON payment_orders(transaction_id)
WHERE transaction_id IS NOT NULL AND transaction_id <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_utr
ON payment_orders(utr)
WHERE utr IS NOT NULL AND utr <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_key
ON payment_orders(generated_key_hash)
WHERE generated_key_hash IS NOT NULL AND generated_key_hash <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_tracking_id
ON payment_orders(payment_tracking_id)
WHERE payment_tracking_id IS NOT NULL AND payment_tracking_id <> '';

CREATE INDEX IF NOT EXISTS idx_payment_orders_device
ON payment_orders(device_id, created_at);

CREATE INDEX IF NOT EXISTS idx_payment_orders_status
ON payment_orders(deleted, payment_status, activation_status, created_at);

CREATE TABLE IF NOT EXISTS payment_tracking_records (
  payment_tracking_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  package_id TEXT NOT NULL DEFAULT '',
  package_name TEXT NOT NULL DEFAULT '',
  expected_amount INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  recipient_upi TEXT NOT NULL DEFAULT '',
  unique_remark TEXT NOT NULL DEFAULT '',
  screenshot_object_key TEXT NOT NULL DEFAULT '',
  screenshot_submitted_at TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'SUBMITTED',
  verification_reason TEXT NOT NULL DEFAULT '',
  extracted_transaction_id TEXT NOT NULL DEFAULT '',
  extracted_utr TEXT NOT NULL DEFAULT '',
  extracted_amount INTEGER NOT NULL DEFAULT 0,
  extracted_remark TEXT NOT NULL DEFAULT '',
  provider_reference TEXT NOT NULL DEFAULT '',
  manual_review_note TEXT NOT NULL DEFAULT '',
  activation_key_id TEXT NOT NULL DEFAULT '',
  activation_key_generated_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_tracking_user
ON payment_tracking_records(user_id, created_at);

CREATE INDEX IF NOT EXISTS idx_payment_tracking_status
ON payment_tracking_records(verification_status, updated_at);

CREATE TABLE IF NOT EXISTS upi_configuration (
  id INTEGER PRIMARY KEY CHECK(id=1),
  active_upi_id TEXT NOT NULL DEFAULT '',
  receiver_name TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
  verification_provider TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT '',
  order_id TEXT NOT NULL DEFAULT '',
  transaction_id TEXT NOT NULL DEFAULT '',
  utr TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0,
  payload_hash TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PROCESSED',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_screenshots (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  sha256_hash TEXT NOT NULL,
  storage_backend TEXT NOT NULL DEFAULT 'D1',
  object_key TEXT NOT NULL DEFAULT '',
  image_data TEXT NOT NULL DEFAULT '',
  ocr_text TEXT NOT NULL DEFAULT '',
  extracted_json TEXT NOT NULL DEFAULT '{}',
  purged_at TEXT NOT NULL DEFAULT '',
  uploaded_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_screenshots_order
ON payment_screenshots(order_id);

CREATE INDEX IF NOT EXISTS idx_payment_screenshots_sha256
ON payment_screenshots(sha256_hash);

CREATE TABLE IF NOT EXISTS purchase_audit_logs (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  key_hash TEXT NOT NULL DEFAULT '',
  key_hint TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_purchase_audit_order
ON purchase_audit_logs(order_id, created_at);

CREATE TABLE IF NOT EXISTS activation_key_requests (
  id TEXT PRIMARY KEY,
  requester_type TEXT NOT NULL DEFAULT 'PUBLIC',
  requester_id TEXT NOT NULL DEFAULT '',
  customer_ref TEXT NOT NULL DEFAULT '',
  device_id TEXT NOT NULL DEFAULT '',
  plan_id TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PENDING',
  order_id TEXT NOT NULL DEFAULT '',
  key_hash TEXT NOT NULL DEFAULT '',
  key_hint TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT NOT NULL DEFAULT '',
  deleted_by TEXT NOT NULL DEFAULT '',
  cancelled_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_key_req_status
ON activation_key_requests(deleted, status, created_at);

CREATE TABLE IF NOT EXISTS app_releases (
  id TEXT PRIMARY KEY,
  app_slot TEXT NOT NULL,
  app_name TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  version_number TEXT NOT NULL DEFAULT '',
  version_code INTEGER NOT NULL DEFAULT 1,
  release_notes TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  file_size INTEGER NOT NULL,
  sha256_hash TEXT NOT NULL,
  storage_mode TEXT NOT NULL DEFAULT 'D1_CHUNKS',
  storage_key TEXT NOT NULL DEFAULT '',
  is_published INTEGER NOT NULL DEFAULT 0,
  download_enabled INTEGER NOT NULL DEFAULT 1,
  uploaded_by TEXT NOT NULL DEFAULT 'MAIN',
  deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT NOT NULL DEFAULT '',
  deleted_by TEXT NOT NULL DEFAULT '',
  released_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_app_releases_slot
ON app_releases(app_slot, deleted, is_published, created_at);

CREATE TABLE IF NOT EXISTS app_release_chunks (
  release_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  chunk_data TEXT NOT NULL,
  PRIMARY KEY (release_id, chunk_index)
);

CREATE TABLE IF NOT EXISTS admin_activity_logs (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL DEFAULT 'MAIN',
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_activity_created
ON admin_activity_logs(module, created_at);

CREATE TABLE IF NOT EXISTS public_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  hit_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS subadmin_pricing_overrides (
  subadmin_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  price INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (subadmin_id, plan_id)
);

CREATE TABLE IF NOT EXISTS subadmins (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  balance INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  subadmin_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  type TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  actor_id TEXT NOT NULL,
  request_id TEXT UNIQUE,
  username_snapshot TEXT NOT NULL DEFAULT '',
  key_hash TEXT NOT NULL DEFAULT '',
  key_hint TEXT NOT NULL DEFAULT '',
  balance_before INTEGER NOT NULL DEFAULT 0,
  balance_after INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_wallet_sub
ON wallet_transactions(subadmin_id, created_at);

CREATE TABLE IF NOT EXISTS key_transactions (
  id TEXT PRIMARY KEY,
  request_id TEXT UNIQUE,
  key_hash TEXT NOT NULL,
  key_hint TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  actor_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  plan_id TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL DEFAULT '',
  previous_duration_minutes INTEGER NOT NULL DEFAULT 0,
  new_duration_minutes INTEGER NOT NULL DEFAULT 0,
  previous_paid_amount INTEGER NOT NULL DEFAULT 0,
  plan_price INTEGER NOT NULL DEFAULT 0,
  charged_amount INTEGER NOT NULL DEFAULT 0,
  new_total_paid INTEGER NOT NULL DEFAULT 0,
  previous_expires_at TEXT NOT NULL DEFAULT '',
  new_expires_at TEXT NOT NULL DEFAULT '',
  balance_before INTEGER NOT NULL DEFAULT 0,
  balance_after INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_key_tx_key
ON key_transactions(key_hash, created_at);

CREATE INDEX IF NOT EXISTS idx_key_tx_owner
ON key_transactions(owner_id, created_at);

CREATE TABLE IF NOT EXISTS billing_requests (
  request_id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  key_hash TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'COMPLETED',
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS key_requests (
  request_id TEXT PRIMARY KEY,
  subadmin_id TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ul_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_updates (
  id INTEGER PRIMARY KEY CHECK(id=1),
  version_code INTEGER NOT NULL DEFAULT 1,
  version_name TEXT NOT NULL DEFAULT '1.0',
  download_url TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  force_update INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS flash_messages (
  id INTEGER PRIMARY KEY CHECK(id=1),
  title TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 0,
  file_url TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS subadmin_balance_requests (
  id TEXT PRIMARY KEY,
  subadmin_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'UPI',
  recipient_upi TEXT NOT NULL DEFAULT '',
  screenshot_id TEXT NOT NULL DEFAULT '',
  utr_ref TEXT NOT NULL DEFAULT '',
  duplicate_screenshot_warning INTEGER NOT NULL DEFAULT 0,
  duplicate_screenshot_refs TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  admin_note TEXT NOT NULL DEFAULT '',
  approved_by TEXT NOT NULL DEFAULT '',
  approved_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subadmin_applications (
  id TEXT PRIMARY KEY,
  subadmin_id TEXT NOT NULL,
  application_status TEXT NOT NULL DEFAULT 'PENDING',
  pdf_token_hash TEXT NOT NULL DEFAULT '',
  registration_date TEXT NOT NULL,
  review_date TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT NOT NULL DEFAULT '',
  rejection_reason TEXT NOT NULL DEFAULT '',
  admin_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subadmin_login_history (
  id TEXT PRIMARY KEY,
  subadmin_id TEXT NOT NULL,
  username TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'SUCCESS',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subadmin_forms (
  id TEXT PRIMARY KEY,
  subadmin_id TEXT NOT NULL,
  form_type TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '{}',
  details_text TEXT NOT NULL DEFAULT '',
  attachment_name TEXT NOT NULL DEFAULT '',
  attachment_mime TEXT NOT NULL DEFAULT '',
  attachment_size INTEGER NOT NULL DEFAULT 0,
  attachment_data TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING',
  admin_note TEXT NOT NULL DEFAULT '',
  status_history_json TEXT NOT NULL DEFAULT '[]',
  reviewed_by TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_subadmin_forms_subadmin
ON subadmin_forms(subadmin_id, created_at);

CREATE INDEX IF NOT EXISTS idx_subadmin_forms_status
ON subadmin_forms(status, form_type, created_at);

