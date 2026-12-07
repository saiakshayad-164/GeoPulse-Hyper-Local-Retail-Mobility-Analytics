"""Regression tests for atomic chunked spatial-join CSV exports."""
import os
import tempfile
import unittest
from unittest.mock import patch

import pandas as pd

from akshaya.src.spatial_join import (
    OUTPUT_COLUMNS,
    write_spatial_join_chunks_csv,
)


class TestAtomicChunkedCsvExport(unittest.TestCase):
    def setUp(self):
        self.stores = pd.DataFrame([
            {
                "Store_ID": "S1",
                "Store_Name": "Central",
                "Latitude": 17.385,
                "Longitude": 78.4867,
            }
        ])
        self.gps = pd.DataFrame([
            {
                "DeviceID": "D1",
                "Latitude": 17.3851,
                "Longitude": 78.4867,
                "Timestamp": "2026-12-06T09:00:00",
            }
        ])

    def test_successful_export_replaces_destination_with_complete_csv(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = os.path.join(directory, "spatial_join_output.csv")
            with open(destination, "w", encoding="utf-8") as existing:
                existing.write("old content\n")

            write_spatial_join_chunks_csv(
                self.gps, self.stores, destination, chunk_size=1
            )

            result = pd.read_csv(destination)
            self.assertEqual(list(result.columns), OUTPUT_COLUMNS)
            self.assertEqual(result.loc[0, "DeviceID"], "D1")
            self.assertTrue(bool(result.loc[0, "Inside_Catchment"]))
            self.assertEqual(
                [name for name in os.listdir(directory) if name.startswith(".spatial_join_")],
                [],
            )

    def test_empty_input_writes_header_only_csv(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = os.path.join(directory, "empty.csv")
            empty_gps = self.gps.iloc[0:0]

            write_spatial_join_chunks_csv(empty_gps, self.stores, destination)

            result = pd.read_csv(destination)
            self.assertEqual(list(result.columns), OUTPUT_COLUMNS)
            self.assertTrue(result.empty)

    def test_failed_later_chunk_preserves_existing_destination_and_cleans_temp(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = os.path.join(directory, "spatial_join_output.csv")
            original_content = "keep this previous export\n"
            with open(destination, "w", encoding="utf-8") as existing:
                existing.write(original_content)

            partial_chunk = pd.DataFrame(
                [{
                    "DeviceID": "D1",
                    "Store_ID": "S1",
                    "Timestamp": "2026-12-06T09:00:00",
                    "Inside_Catchment": True,
                    "Distance_Meters": 12.5,
                }],
                columns=OUTPUT_COLUMNS,
            )

            def failing_chunks(*args, **kwargs):
                yield partial_chunk
                raise RuntimeError("simulated second-chunk failure")

            with patch(
                "akshaya.src.spatial_join.spatial_join_chunks",
                side_effect=failing_chunks,
            ):
                with self.assertRaisesRegex(RuntimeError, "second-chunk failure"):
                    write_spatial_join_chunks_csv(
                        self.gps, self.stores, destination, chunk_size=1
                    )

            with open(destination, encoding="utf-8") as existing:
                self.assertEqual(existing.read(), original_content)
            self.assertEqual(
                [name for name in os.listdir(directory) if name.startswith(".spatial_join_")],
                [],
            )


    def test_replace_failure_preserves_destination_and_cleans_temp(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = os.path.join(directory, "spatial_join_output.csv")
            original_content = "previous complete export\n"
            with open(destination, "w", encoding="utf-8") as existing:
                existing.write(original_content)

            with patch(
                "akshaya.src.spatial_join.os.replace",
                side_effect=OSError("simulated replace failure"),
            ):
                with self.assertRaisesRegex(OSError, "replace failure"):
                    write_spatial_join_chunks_csv(
                        self.gps, self.stores, destination, chunk_size=1
                    )

            with open(destination, encoding="utf-8") as existing:
                self.assertEqual(existing.read(), original_content)
            self.assertEqual(
                [name for name in os.listdir(directory) if name.startswith(".spatial_join_")],
                [],
            )



if __name__ == "__main__":
    unittest.main()
