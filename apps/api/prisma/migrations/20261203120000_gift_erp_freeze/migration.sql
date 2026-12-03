-- Add the after-sale hold state without changing existing cards or orders.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "CommerceGiftCard"
  DROP CONSTRAINT "gift_card_status_check",
  ADD CONSTRAINT "gift_card_status_check"
    CHECK (status IN ('DRAFT','ACTIVE','REDEEMED','VOID','FROZEN'));
COMMIT;
