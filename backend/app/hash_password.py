"""Run interactively; the password is never a command-line argument."""
import warnings
from getpass import GetPassWarning, getpass
from .auth import password_hash


def main():
    # Refuse getpass's echoed fallback when no secure terminal is available.
    warnings.simplefilter("error", GetPassWarning)
    try:
        password = getpass("Owner password: ")
        confirmation = getpass("Confirm password: ")
    except GetPassWarning:
        raise SystemExit("Run this command in an interactive terminal with hidden password input.") from None
    if not 1 <= len(password) <= 1024:
        raise SystemExit("Enter a nonempty password of at most 1024 characters.")
    if password != confirmation:
        raise SystemExit("Passwords do not match.")
    print(password_hash(password))


if __name__ == "__main__":
    main()
