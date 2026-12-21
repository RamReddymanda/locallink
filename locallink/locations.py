"""Approximate Warangal locality landmarks, never individual addresses."""

from math import asin, cos, radians, sin, sqrt

CENTRES = {
    "hanamkonda": (18.010, 79.568),
    "kazipet": (17.981, 79.513),
    "nakkalagutta": (18.005, 79.544),
    "subedari": (17.989, 79.547),
    "warangal": (17.969, 79.594),
    "housing board colony": (17.999, 79.549),
}


def centre(area):
    if area and area.active and area.city.casefold() == "warangal":
        return CENTRES.get(area.locality.casefold())


def distance_km(origin, destination):
    if not origin or not destination:
        return None
    a, b = map(radians, origin)
    c, d = map(radians, destination)
    h = sin((c - a) / 2) ** 2 + cos(a) * cos(c) * sin((d - b) / 2) ** 2
    return round(12742 * asin(sqrt(h)), 1)
