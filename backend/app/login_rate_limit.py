"""In-memory sliding-window limiter for failed login attempts.

No new dependency is required. State lives on the Flask app so tests and
separate application instances never share counters.
"""

import threading
import time
from collections import defaultdict, deque


class LoginRateLimiter:
    def __init__(self, max_attempts, window_seconds):
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._failures = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, attempts, now):
        cutoff = now - self.window_seconds
        while attempts and attempts[0] <= cutoff:
            attempts.popleft()

    def blocked_for(self, key):
        """Return seconds until retry is allowed, or 0 when the request may pass."""
        now = time.monotonic()
        with self._lock:
            attempts = self._failures.get(key)
            if not attempts:
                return 0
            self._prune(attempts, now)
            if not attempts:
                self._failures.pop(key, None)
                return 0
            if len(attempts) < self.max_attempts:
                return 0
            return max(1, int(attempts[0] + self.window_seconds - now + 0.999))

    def record_failure(self, key):
        now = time.monotonic()
        with self._lock:
            attempts = self._failures[key]
            self._prune(attempts, now)
            attempts.append(now)

    def reset(self, key):
        with self._lock:
            self._failures.pop(key, None)


def login_attempt_key(remote_addr, username):
    return (remote_addr or "unknown", (username or "").strip().lower())
