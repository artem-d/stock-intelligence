"""Train the watchlist dashboard's XGBoost model on a single stock."""
import json
import sys

try:
    import numpy as np
    from xgboost import XGBClassifier
except (ImportError, OSError) as error:
    print(error, file=sys.stderr)
    print(json.dumps({"error": "Forecast dependencies unavailable. Run uv sync --python 3.12."}))
    sys.exit(0)

rows = json.load(sys.stdin)
if len(rows) < 50:
    print(json.dumps({"error": "Insufficient price history to train the forecast."}))
    sys.exit(0)

features = np.array([[row["close"], row["dailyReturn"], row["ma7"], row["atr14"]] for row in rows])
labels = (features[1:, 0] > features[:-1, 0]).astype(int)
if len(np.unique(labels)) < 2:
    print(json.dumps({"error": "Insufficient price history to train the forecast."}))
    sys.exit(0)

model = XGBClassifier(
    n_estimators=50, max_depth=3, learning_rate=0.1, random_state=42,
    eval_metric="logloss", n_jobs=1,
)
# The latest bar has no known next close and is reserved for inference.
model.fit(features[:-1], labels)
trend = "Bullish" if model.predict(features[-1:])[0] == 1 else "Bearish"
print(json.dumps({"trend": trend, "asOf": rows[-1]["date"]}))
