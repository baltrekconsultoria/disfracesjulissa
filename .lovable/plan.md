
## Fix: SKU Sequence Out of Sync

### Problem
The SKU auto-generation sequence (`disfraces_sku_seq`) is currently at value **6**, but the test data inserted SKUs from `DJ-000001` to `DJ-000050` manually (bypassing the sequence). When you create a new costume, the trigger generates `DJ-000007`, which already exists, causing the "duplicate key" error.

### Solution
Run a single database migration to reset the sequence to the current maximum SKU number in the table:

```sql
SELECT setval('public.disfraces_sku_seq',
  COALESCE(
    (SELECT MAX(CAST(SUBSTRING(sku FROM 4) AS INTEGER))
     FROM public.disfraces
     WHERE sku ~ '^DJ-[0-9]+$'),
    0
  )
);
```

This sets the sequence to **50**, so the next auto-generated SKU will be `DJ-000051`.

### Technical Details
- **Root cause**: The test data INSERT used explicit SKU values (`DJ-000001`..`DJ-000050`), which doesn't advance the sequence.
- **Fix scope**: One migration, zero code changes needed.
- **No code changes required** -- the trigger logic (`generate_disfraz_sku`) is correct; it just needs the sequence re-synced.
