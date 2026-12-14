import unittest
from unittest.mock import Mock, patch

from alarm_app.detector import ObjectDetectionWorker, enumerate_camera_indices


class DetectorTests(unittest.TestCase):
    def test_worker_emits_detected_for_selected_coco_class(self) -> None:
        camera = Mock()
        camera.isOpened.return_value = True
        camera.read.return_value = (True, object())
        result = Mock()
        result.boxes = [object()]
        result.plot.return_value = "annotated frame"
        model = Mock()
        model.predict.return_value = [result]
        video_capture = Mock(return_value=camera)

        events: list[str] = []
        camera.isOpened.side_effect = lambda: events.append("camera_open") or True
        model_factory = Mock(side_effect=lambda *_: events.append("load_model") or model)
        with (
            patch("alarm_app.detector.YOLO", model_factory),
            patch("alarm_app.detector.cv2.VideoCapture", video_capture),
        ):
            worker = ObjectDetectionWorker(
                39,
                2,
                "camera unavailable",
                "camera read failed",
            )
            frames: list[object] = []
            camera_ready: list[bool] = []
            detected: list[bool] = []
            errors: list[str] = []
            finished: list[bool] = []
            worker.frame_ready.connect(frames.append)
            worker.camera_ready.connect(lambda: camera_ready.append(True))
            worker.detected.connect(lambda: detected.append(True))
            worker.error.connect(errors.append)
            worker.finished.connect(lambda: finished.append(True))

            worker.run()

        self.assertEqual(model.predict.call_args.kwargs["classes"], [39])
        self.assertEqual(events, ["camera_open", "load_model"])
        video_capture.assert_called_once_with(2, 700)
        self.assertEqual(
            camera.isOpened.call_count,
            1,
        )
        self.assertEqual(frames, ["annotated frame"])
        self.assertEqual(camera_ready, [True])
        self.assertEqual(detected, [True])
        self.assertEqual(errors, [])
        self.assertEqual(finished, [True])
        camera.release.assert_called_once()

    def test_camera_enumeration_returns_available_indices(self) -> None:
        cameras = []
        for opened in (True, False, True):
            camera = Mock()
            camera.isOpened.return_value = opened
            cameras.append(camera)

        with patch(
            "alarm_app.detector.cv2.VideoCapture",
            side_effect=cameras,
        ) as video_capture:
            indices = enumerate_camera_indices(max_index=2)

        self.assertEqual(indices, [0, 2])
        self.assertEqual(video_capture.call_count, 3)
        for camera in cameras:
            camera.release.assert_called_once()


if __name__ == "__main__":
    unittest.main()
