ALTER TABLE trusted_devices ADD COLUMN public_id TEXT;
UPDATE trusted_devices SET public_id = lower(hex(randomblob(16))) WHERE public_id IS NULL;
CREATE UNIQUE INDEX trusted_devices_public_id ON trusted_devices(public_id);
