"""Edge-case tests for GPS/store inputs in the baseline spatial join."""
import unittest
import pandas as pd

from akshaya.src.spatial_join import spatial_join_gps_to_stores, spatial_join_chunks, OUTPUT_COLUMNS


class TestSpatialJoinInputEdges(unittest.TestCase):
    def setUp(self):
        self.stores = pd.DataFrame([
            {"Store_ID": "S1", "Store_Name": "One", "Latitude": 17.385, "Longitude": 78.4867},
        ])
        self.valid_ping = {"DeviceID": "D1", "Latitude": 17.385, "Longitude": 78.4867, "Timestamp": "t1"}

    def test_empty_gps_returns_schema(self):
        empty = pd.DataFrame(columns=["DeviceID", "Latitude", "Longitude", "Timestamp"])
        result = spatial_join_gps_to_stores(empty, self.stores)
        self.assertEqual(list(result.columns), OUTPUT_COLUMNS)
        self.assertEqual(len(result), 0)

    def test_invalid_latitude_is_rejected(self):
        gps = pd.DataFrame([{**self.valid_ping, "Latitude": 91}])
        with self.assertRaisesRegex(ValueError, "Invalid GPS coordinates"):
            spatial_join_gps_to_stores(gps, self.stores)

    def test_invalid_longitude_is_rejected(self):
        gps = pd.DataFrame([{**self.valid_ping, "Longitude": -181}])
        with self.assertRaisesRegex(ValueError, "Invalid GPS coordinates"):
            spatial_join_gps_to_stores(gps, self.stores)

    def test_non_numeric_coordinates_are_rejected(self):
        gps = pd.DataFrame([{**self.valid_ping, "Latitude": "north"}])
        with self.assertRaisesRegex(ValueError, "Invalid GPS coordinates"):
            list(spatial_join_chunks(gps, self.stores))

    def test_invalid_store_coordinates_are_rejected(self):
        stores = pd.DataFrame([{"Store_ID": "Sbad", "Store_Name": "Bad", "Latitude": 91, "Longitude": 78.0}])
        with self.assertRaisesRegex(ValueError, "Invalid coordinates for store"):
            spatial_join_gps_to_stores(pd.DataFrame([self.valid_ping]), stores)


if __name__ == "__main__":
    unittest.main()
