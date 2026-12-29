"""Where tables stand in the venue (used by the 3D view).

Coordinates are metres from the middle of the garden: x runs from one long side (-20) to the other (+20),
z from the stage (-30) to the entrance (+30). The fixed parts of the venue are drawn by the frontend, in
frontend/src/features/seating3d/scene/venuePlan.ts: keep the spots below clear of them.
"""

MAX_X = 18.0
MAX_Z = 28.0
SAME_SPOT = 2.5  # two table centres closer than this would overlap


def _both_sides(xs, zs):
    return [(side * x, z) for z in zs for x in xs for side in (-1, 1)]


# Spots taken from a satellite photo of the venue set up for a wedding, nearest the dance floor first.
SPOTS = [
    *_both_sides([7.2, 11.0], [-11.0, -6.5, -2.0, 2.5, 7.0]),
    *_both_sides([4.5, 10.0], [12.0]),
    *_both_sides([17.0], [-12.0, -7.5, -3.0, 1.5, 6.0, 10.5, 15.0]),
    *_both_sides([7.5, 11.5], [17.0]),
    (0.0, 7.5),
    (0.0, 16.0),
]


def next_spot(taken) -> tuple[float, float]:
    """The first free spot. When all are taken, tables double up slightly offset, to be moved by hand."""
    taken = list(taken)
    for x, z in SPOTS:
        if all((x - tx) ** 2 + (z - tz) ** 2 >= SAME_SPOT**2 for tx, tz in taken):
            return x, z
    x, z = SPOTS[len(taken) % len(SPOTS)]
    return x, z + 1.0


def resolve_chairs(seats, capacity: int) -> dict:
    """{seat assignment id: chair number}. Nobody chooses a chair, but each guest keeps theirs.

    Guests without a valid chair (seated before chairs existed, or the table shrank) get the first free one.
    """
    chairs, used, homeless = {}, set(), []
    for seat in seats:
        if seat.chair is not None and seat.chair < capacity and seat.chair not in used:
            chairs[seat.id] = seat.chair
            used.add(seat.chair)
        else:
            homeless.append(seat)
    free = (n for n in range(capacity + len(homeless)) if n not in used)
    for seat in sorted(homeless, key=lambda s: str(s.id)):
        chairs[seat.id] = next(free)
    return chairs
