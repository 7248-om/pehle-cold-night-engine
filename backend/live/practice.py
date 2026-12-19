"""Practice weather: a simulated cold night for training and demo videos, chosen per zone by an admin.

Everything else stays real (accounts, farms, emails). Every screen and email marks the forecast as
simulated, because its source is not Open-Meteo. Never use it to warn farmers about real weather.
"""

from .testing import fake_fetcher

SOURCE = "Practice forecast: simulated cold night"
MODES = ("real", "practice")


def practice_fetcher():
    fetch = fake_fetcher("cold")
    fetch.label = SOURCE
    return fetch
