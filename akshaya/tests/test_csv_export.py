"""Tests for the spatial join CSV export helpers."""
import tempfile
import unittest
from pathlib import Path

import pandas as pd

from akshaya.src.spatial_join import (
    OUTPUT_COLUMNS,
    spatial_join_gps_to_stores,
    write_spatial_join_csv,
    write_spatial_join_chunks_csv,
)


class TestSpatialJoinCSVExport(unittest.TestCase):
    def setUp(self):
        self.stores = pd.DataFrame([
            {"Store_ID": "S1", "Store_Name": "Near", "Latitude": 17.385, "Longitude": 78.4867},
        ])
        self.gps = pd.DataFrame([
            {"DeviceID": "D1", "Latitude": 17.385, "Longitude": 78.4867, "Timestamp": "t1"},
            {"DeviceID": "D2", "Latitude": 17.8, "Longitude": 78.9, "Timestamp": "t2"},
        ])
        self.result = spatial_join_gps_to_stores(self.gps, self.stores)

    def test_standard_csv_has_expected_schema_and_rows(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "output.csv"
            write_spatial_join_csv(self.result, path)
            loaded = pd.read_csv(path)
            self.assertEqual(list(loaded.columns), OUTPUT_COLUMNS)
            self.assertEqual(len(loaded), len(self.result))
            self.assertEqual(loaded["DeviceID"].tolist(), ["D1", "D2"])

    def test_chunked_csv_matches_standard_export(self):
        with tempfile.TemporaryDirectory() as temp:
            standard = Path(temp) / "standard.csv"
            chunked = Path(temp) / "chunked.csv"
            write_spatial_join_csv(self.result, standard)
            write_spatial_join_chunks_csv(self.gps, self.stores, chunked, chunk_size=1)
            pd.testing.assert_frame_equal(pd.read_csv(standard), pd.read_csv(chunked))

    def test_empty_chunked_export_still_writes_header(self):
        empty_gps = self.gps.iloc[0:0]
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "empty.csv"
            write_spatial_join_chunks_csv(empty_gps, self.stores, path, chunk_size=1)
            loaded = pd.read_csv(path)
            self.assertEqual(list(loaded.columns), OUTPUT_COLUMNS)
            self.assertEqual(len(loaded), 0)

    def test_standard_export_rejects_missing_output_columns(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "bad.csv"
            with self.assertRaisesRegex(ValueError, "missing columns"):
                write_spatial_join_csv(pd.DataFrame({"DeviceID": ["D1"]}), path)


if __name__ == "__main__":
    unittest.main()
