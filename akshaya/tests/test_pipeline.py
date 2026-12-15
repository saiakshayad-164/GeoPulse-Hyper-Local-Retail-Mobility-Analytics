"""End-to-end tests for the Member 2 CSV pipeline."""
import json
import tempfile
import unittest
from pathlib import Path

import pandas as pd

from akshaya.src.pipeline import run_pipeline


class TestGeospatialPipeline(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)
        self.gps_path = self.root / "gps.csv"
        self.stores_path = self.root / "stores.csv"
        self.output_dir = self.root / "output"

        pd.DataFrame([
            {
                "DeviceID": "device-1",
                "Latitude": 17.3851,
                "Longitude": 78.4867,
                "Timestamp": "2026-12-10T09:30:00",
            },
            {
                "DeviceID": "device-2",
                "Latitude": 17.3900,
                "Longitude": 78.4900,
                "Timestamp": "2026-12-10T09:35:00",
            },
        ]).to_csv(self.gps_path, index=False)

        pd.DataFrame([
            {
                "Store_ID": "store-1",
                "Store_Name": "Central Store",
                "Latitude": 17.3850,
                "Longitude": 78.4867,
            }
        ]).to_csv(self.stores_path, index=False)

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_valid_inputs_generate_all_handoff_files_and_summary(self):
        summary = run_pipeline(
            self.gps_path,
            self.stores_path,
            self.output_dir,
            radius_m=500,
            chunk_size=1,
        )

        expected_files = {
            "gps_validation_report.csv",
            "store_validation_report.csv",
            "store_catchments.csv",
            "spatial_join_output.csv",
            "run_summary.json",
        }
        self.assertEqual(
            {path.name for path in self.output_dir.iterdir()},
            expected_files,
        )
        self.assertEqual(summary["status"], "completed")
        self.assertEqual(summary["gps_input_rows"], 2)
        self.assertEqual(summary["store_input_rows"], 1)
        self.assertEqual(summary["catchment_count"], 1)
        self.assertEqual(summary["gps_validation"]["invalid_rows"], 0)
        self.assertEqual(summary["store_validation"]["invalid_rows"], 0)

        spatial_output = pd.read_csv(self.output_dir / "spatial_join_output.csv")
        self.assertEqual(
            list(spatial_output.columns),
            [
                "DeviceID",
                "Store_ID",
                "Timestamp",
                "Inside_Catchment",
                "Distance_Meters",
            ],
        )
        self.assertEqual(len(spatial_output), 2)
        self.assertTrue(bool(spatial_output.loc[0, "Inside_Catchment"]))

        catchments = pd.read_csv(self.output_dir / "store_catchments.csv")
        self.assertIn("POLYGON", catchments.loc[0, "geometry"])

        saved_summary = json.loads(
            (self.output_dir / "run_summary.json").read_text(encoding="utf-8")
        )
        self.assertEqual(saved_summary, summary)

    def test_failed_rerun_removes_stale_outputs_from_previous_success(self):
        run_pipeline(
            self.gps_path,
            self.stores_path,
            self.output_dir,
            radius_m=500,
            chunk_size=1,
        )
        self.assertTrue((self.output_dir / "spatial_join_output.csv").is_file())
        self.assertTrue((self.output_dir / "run_summary.json").is_file())

        gps = pd.read_csv(self.gps_path)
        gps.loc[0, "Latitude"] = 120
        gps.to_csv(self.gps_path, index=False)

        with self.assertRaisesRegex(ValueError, "Input validation failed"):
            run_pipeline(self.gps_path, self.stores_path, self.output_dir)

        self.assertTrue((self.output_dir / "gps_validation_report.csv").is_file())
        self.assertTrue((self.output_dir / "store_validation_report.csv").is_file())
        self.assertFalse((self.output_dir / "store_catchments.csv").exists())
        self.assertFalse((self.output_dir / "spatial_join_output.csv").exists())
        self.assertFalse((self.output_dir / "run_summary.json").exists())

    def test_invalid_gps_stops_processing_but_keeps_validation_reports(self):
        gps = pd.read_csv(self.gps_path)
        gps.loc[0, "Latitude"] = 120
        gps.to_csv(self.gps_path, index=False)

        with self.assertRaisesRegex(ValueError, "Input validation failed"):
            run_pipeline(self.gps_path, self.stores_path, self.output_dir)

        self.assertTrue((self.output_dir / "gps_validation_report.csv").is_file())
        self.assertTrue((self.output_dir / "store_validation_report.csv").is_file())
        self.assertFalse((self.output_dir / "spatial_join_output.csv").exists())
        report = pd.read_csv(self.output_dir / "gps_validation_report.csv")
        self.assertFalse(bool(report.loc[0, "is_valid"]))


if __name__ == "__main__":
    unittest.main()
