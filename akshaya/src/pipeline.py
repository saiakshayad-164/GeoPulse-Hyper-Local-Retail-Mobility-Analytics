"""Run the Member 2 geospatial workflow from input CSVs to handoff outputs.

Run from the repository root:
    python -m akshaya.src.pipeline --gps akshaya/data/input/gps_pings.csv \
        --stores akshaya/data/input/stores.csv --output-dir akshaya/data/output
"""
import argparse
import json
import math
import numbers
from pathlib import Path

import pandas as pd

from akshaya.src.catchments import build_store_catchments
from akshaya.src.spatial_join import write_spatial_join_chunks_csv
from akshaya.src.spatial_processing import (
    validate_gps_pings,
    validate_stores,
    validation_summary,
)


PIPELINE_OUTPUT_FILES = (
    "gps_validation_report.csv",
    "store_validation_report.csv",
    "store_catchments.csv",
    "spatial_join_output.csv",
    "run_summary.json",
)


def run_pipeline(gps_path, stores_path, output_dir, radius_m=500, chunk_size=1000):
    """Validate inputs, build catchments, export matches and write a run summary.

    Validation reports are written even when invalid rows are found. Processing
    stops before catchment generation or matching if either input has invalid
    rows, preventing silently incomplete downstream output.
    """
    # Validate configuration before removing artifacts from an earlier run.
    # A bad option must never destroy previously generated handoff files.
    if isinstance(radius_m, bool):
        raise ValueError("radius_m must be a finite positive number")
    try:
        radius_m = float(radius_m)
    except (TypeError, ValueError):
        raise ValueError("radius_m must be a finite positive number") from None
    if not math.isfinite(radius_m) or radius_m <= 0:
        raise ValueError("radius_m must be a finite positive number")
    if (
        isinstance(chunk_size, bool)
        or not isinstance(chunk_size, numbers.Integral)
        or chunk_size < 1
    ):
        raise ValueError("chunk_size must be a positive integer")

    gps_path = Path(gps_path)
    stores_path = Path(stores_path)
    output_dir = Path(output_dir)
    if not gps_path.is_file():
        raise FileNotFoundError(f"GPS input file not found: {gps_path}")
    if not stores_path.is_file():
        raise FileNotFoundError(f"Store input file not found: {stores_path}")

    output_dir.mkdir(parents=True, exist_ok=True)
    # Remove artifacts from an earlier run so a failed validation cannot leave
    # stale spatial results or a misleading "completed" summary for this run.
    for filename in PIPELINE_OUTPUT_FILES:
        stale_output = output_dir / filename
        if stale_output.is_file():
            stale_output.unlink()

    gps = pd.read_csv(gps_path)
    stores = pd.read_csv(stores_path)

    gps_report = validate_gps_pings(gps)
    store_report = validate_stores(stores)
    gps_report.to_csv(output_dir / "gps_validation_report.csv", index=False)
    store_report.to_csv(output_dir / "store_validation_report.csv", index=False)

    gps_summary = validation_summary(gps_report)
    store_summary = validation_summary(store_report)
    if gps_summary["invalid_rows"] or store_summary["invalid_rows"]:
        raise ValueError(
            "Input validation failed. Review gps_validation_report.csv and "
            "store_validation_report.csv in the output directory."
        )
    if stores.empty:
        raise ValueError("Store input must contain at least one store")

    catchments = build_store_catchments(stores, radius_m=radius_m)
    catchment_export = catchments.copy()
    catchment_export["geometry"] = catchment_export["geometry"].map(
        lambda geometry: geometry.wkt
    )
    catchment_export.to_csv(output_dir / "store_catchments.csv", index=False)

    spatial_output = output_dir / "spatial_join_output.csv"
    write_spatial_join_chunks_csv(
        gps, stores, spatial_output, radius_m=radius_m, chunk_size=chunk_size
    )
    output_rows = sum(1 for _ in spatial_output.open(encoding="utf-8")) - 1

    summary = {
        "status": "completed",
        "processing_engine": "Pandas + PyProj + Shapely",
        "distributed_spark_sedona": False,
        "radius_meters": float(radius_m),
        "chunk_size": int(chunk_size),
        "gps_validation": gps_summary,
        "store_validation": store_summary,
        "gps_input_rows": int(len(gps)),
        "store_input_rows": int(len(stores)),
        "catchment_count": int(len(catchments)),
        "spatial_join_output_rows": int(max(output_rows, 0)),
        "outputs": [
            "gps_validation_report.csv",
            "store_validation_report.csv",
            "store_catchments.csv",
            "spatial_join_output.csv",
            "run_summary.json",
        ],
    }
    summary_path = output_dir / "run_summary.json"
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


def main():
    parser = argparse.ArgumentParser(
        description="Run the GeoPulse Member 2 geospatial CSV workflow."
    )
    parser.add_argument("--gps", required=True, help="Path to GPS pings CSV")
    parser.add_argument("--stores", required=True, help="Path to store master CSV")
    parser.add_argument("--output-dir", required=True, help="Directory for generated outputs")
    parser.add_argument("--radius-m", type=float, default=500, help="Catchment radius in meters")
    parser.add_argument("--chunk-size", type=int, default=1000, help="GPS rows per processing chunk")
    args = parser.parse_args()

    try:
        summary = run_pipeline(
            args.gps,
            args.stores,
            args.output_dir,
            radius_m=args.radius_m,
            chunk_size=args.chunk_size,
        )
    except (OSError, ValueError) as error:
        parser.exit(1, f"Pipeline failed: {error}\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
