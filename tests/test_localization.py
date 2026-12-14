import unittest

from alarm_app.localization import load_locale


class LocalizationTests(unittest.TestCase):
    def test_traditional_chinese_locale_has_all_coco_classes(self) -> None:
        locale = load_locale()

        self.assertEqual(len(locale["coco_classes"]), 80)
        self.assertEqual(locale["coco_classes"][39], "瓶子")
        self.assertEqual(locale["coco_classes"][69], "烤箱")
        self.assertEqual(locale["coco_classes"][79], "牙刷")
        self.assertIn("{item}", locale["scan_prompt"])


if __name__ == "__main__":
    unittest.main()
