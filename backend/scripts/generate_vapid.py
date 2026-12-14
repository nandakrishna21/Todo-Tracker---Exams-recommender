"""Generate a VAPID keypair for LifeOS push notifications.

Run once:
    python scripts/generate_vapid.py

Copy the printed values into your Render environment variables
(PUSH_VAPID_PUBLIC_KEY / PUSH_VAPID_PRIVATE_KEY) and never commit them.
Also set PUSH_CRON_SECRET on the server and as a GitHub Actions secret.
"""

from py_vapid import VAPID


def main() -> None:
    vapid = VAPID()
    vapid.generate_keys()
    print(f"PUSH_VAPID_PUBLIC_KEY={vapid.public_key}")
    print(f"PUSH_VAPID_PRIVATE_KEY={vapid.private_key}")


if __name__ == "__main__":
    main()
