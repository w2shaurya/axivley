# Benchmark protocol

**DRAFT (pre-freeze)**

Plan three disjoint sets. A clip belongs to one set.

| Set | Planned clips |
|---|---:|
| Development | 8 |
| Tuning | 16 |
| Held-out | 48 (24 squat, 24 overhead arm raise) |

Freeze the protocol, eligibility and measurement rules, and assessment build before unblinding the held-out set. Keep raw clips and private records outside version control.

## Reference CSV headers

Clips

```csv
clip_id,person_code,split,movement,condition,requested_view,actual_view,duration_s,manual_count,count_eligible,measure_eligible,reason
```

Events for the timing subset

```csv
clip_id,rep_id,start_s,peak_or_bottom_s,end_s,annotation_notes
```

Manual landmarks for the optional 2D angle check

```csv
clip_id,timestamp_s,landmark,x_px,y_px,width_px,height_px
```

## Prediction export header

```csv
clip_id,build_hash,quality_status,rejection_reason,predicted_count,event_times,metric_name,value,units,processing_time_ms,error
```
