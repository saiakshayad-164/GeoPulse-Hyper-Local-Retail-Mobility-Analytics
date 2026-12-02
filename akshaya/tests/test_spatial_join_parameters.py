"""Tests for strict spatial join parameter validation."""
import unittest
import pandas as pd

from akshaya.src.spatial_join import spatial_join_chunks


class TestSpatialJoinParameterValidation(unittest.TestCase):
    def setUp(self):
        self.gps = pd.DataFrame([
            {"DeviceID": "D1", "Latitude": 17.385, "Longitude": 78.4867, "Timestamp": "t1"}
        ])
        self.stores = pd.DataFrame([
            {"Store_ID": "S1", "Store_Name": "One", "Latitude": 17.385, "Longitude": 78.4867}
        ])

    def test_nan_radius_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "finite positive"):
            list(spatial_join_chunks(self.gps, self.stores, radius_m=float("nan")))

    def test_infinite_radius_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "finite positive"):
            list(spatial_join_chunks(self.gps, self.stores, radius_m=float("inf")))

    def test_non_numeric_radius_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "finite positive"):
            list(spatial_join_chunks(self.gps, self.stores, radius_m="wide"))

    def test_positive_numeric_string_radius_is_accepted(self):
        result = pd.concat(list(spatial_join_chunks(self.gps, self.stores, radius_m="500")))
        self.assertEqual(len(result), 1)
        self.assertTrue(result.iloc[0]["Inside_Catchment"])

    def test_fractional_chunk_size_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "positive integer"):
            list(spatial_join_chunks(self.gps, self.stores, chunk_size=1.5))

    def test_boolean_chunk_size_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "positive integer"):
            list(spatial_join_chunks(self.gps, self.stores, chunk_size=True))


if __name__ == "__main__":
    unittest.main()
