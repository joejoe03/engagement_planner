from django.db import migrations

from seating.layout import next_spot
from seating.services import natural_key


def place_tables(apps, schema_editor):
    """Tables made before the 3D view all start at 0,0: give each its own spot in the venue."""
    SeatingTable = apps.get_model("seating", "SeatingTable")
    taken: dict = {}
    for table in sorted(SeatingTable.objects.all(), key=lambda t: natural_key(t.name)):
        spots = taken.setdefault(table.event_id, [])
        table.x, table.z = next_spot(spots)
        spots.append((table.x, table.z))
        table.save(update_fields=["x", "z"])


class Migration(migrations.Migration):

    dependencies = [
        ("seating", "0003_table_layout_and_chairs"),
    ]

    operations = [
        migrations.RunPython(place_tables, migrations.RunPython.noop),
    ]
