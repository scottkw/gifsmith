# GIPHY check with the user's real key, 2026-12-30

Run by the user: `python3 -I scripts/giphy-check.py`. Read from their terminal.

| Question | Answer |
|---|---|
| Trending, two pages | HTTP 200, 200 |
| Lookup limit | 100 IDs asked for, 99 returned: not cut to 50 |
| Real IDs | 99 of 99 came back |
| Made-up ID | left out of the answer, no error |
| Order | kept |
| `response_id` | set |
| GIFs without `fixed_width` or `original` address | 0, 0 |
| Answer size | 0.93 MB (the app accepts up to 8 MB) |
| Limit headers | none |
| Clip lookup | skipped, no Clip given |

**Decision:** the 100-ID lookup and "left out means removed" stay as built. No code change.

**Still unknown:** whether this key may look up Clips, how a deleted Clip comes back, and how a GIF that
once existed and was deleted comes back (only a made-up ID was tried).
