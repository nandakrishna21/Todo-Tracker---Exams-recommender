"""Generate a VAPID keypair for LifeOS push notifications.

Run once:
    python scripts/generate_vapid.py

Copy the printed values into your Render environment variables
(PUSH_VAPID_PUBLIC_KEY / PUSH_VAPID_PRIVATE_KEY) and never commit them.
Also set PUSH_CRON_SECRET on the server and as a GitHub Actions secret.
"""

import base64

try:
    from py_vapid import VAPID
except ImportError:
    from py_vapid import Vapid as VAPID


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def main() -> None:
    vapid = VAPID()
    vapid.generate_keys()
    numbers = vapid.private_key.private_numbers()
    public_numbers = numbers.public_numbers
    public_raw = _b64(
        b"\x04"
        + public_numbers.x.to_bytes(32, "big")
        + public_numbers.y.to_bytes(32, "big")
    )
    private_raw = _b64(numbers.private_value.to_bytes(32, "big"))
    print(f"PUSH_VAPID_PUBLIC_KEY={public_raw}")
    print(f"PUSH_VAPID_PRIVATE_KEY={private_raw}")


if __name__ == "__main__":
    main()
