"""models.py on tensors made by hand, each saying one thing in the chip's own numbers. Needs numpy and OpenCV, as the
Raspberry Pi has them: python3 -m unittest discover starter/test (or uv run --with numpy,opencv-python-headless …)."""
import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import camera  # noqa: E402
import models  # noqa: E402

SIZE = np.array([640, 360], np.float32)   # a 16:9 frame in the top of the 640 square


def logit(p: float) -> float:
    return float(np.log(p / (1 - p)))


class Models(unittest.TestCase):
    def near(self, found, wanted, slack=0.01):
        np.testing.assert_allclose(found, wanted, atol=slack)

    def test_detection_scales_from_the_square_to_the_frame(self):
        rows = [[] for _ in models.LABELS]
        rows[16] = [(0.28125, 0.25, 0.5625, 0.75, 0.9), (0, 0, 1, 1, 0.1)]
        dog, = models.detected(rows, SIZE, (640, 640), 0.45)
        self.assertEqual((dog["label"], dog["score"]), ("dog", 0.9))
        self.near(dog["box"], [0.25, 0.5, 0.5, 0.5])

    def test_pose_finds_one_person_once(self):
        outputs = [np.zeros((grid, grid, depth), np.float32) for grid in (20, 40, 80) for depth in (64, 1, 51)]
        edges, score, body = outputs[3:6]                       # the grid of 40: cells of 16 pixels
        for column, sure in ((20, 0.9), (21, 0.8)):             # two cells see the same person
            score[10, column, 0] = sure
            for edge, reach in enumerate((5, 4, 5, 6)):         # cells to the left, up, right, down
                edges[10, column, edge * 16 + reach] = 50
            body[10, column] = np.tile((0.25, 0.25, logit(0.9)), 17)   # every point: the cell's middle
        person, = models.posed(outputs, SIZE, 640, 0.45)
        self.assertEqual(person["score"], 0.9)
        # The middle is (328, 168): 80 left and right of it, 64 above, 96 below.
        self.near(person["box"], [248 / 640, 104 / 360, 160 / 640, 160 / 360])
        self.assertEqual(len(person["points"]), 17)
        self.near(person["points"][0], [328 / 640, 168 / 360, 0.9])
        self.assertEqual(models.posed([np.zeros_like(o) for o in outputs], SIZE, 640, 0.45), [])

    def test_segmentation_outlines_a_thing_inside_its_box(self):
        pictures = np.full((160, 160, 32), -1, np.float32)
        pictures[20:60, 40:80, 0] = 1                           # a square of 160 pixels at (160, 80)
        pictures[100:110, 0:10, 0] = 1                          # and something outside the box
        outputs = [pictures] + [np.full((grid, grid, 351), -20, np.float32) for grid in (20, 40, 80)]
        cell = outputs[1].reshape(20, 20, 3, 117)[5, 7, 0]      # cells of 32 pixels, the shape of 116 x 90
        cell[:2] = logit(0.5)                                   # the cell's middle: (240, 176)
        cell[2:4] = logit(np.sqrt(200 / 116) / 2), logit(np.sqrt(200 / 90) / 2)   # 200 x 200 pixels
        cell[4], cell[5 + 57], cell[85:] = 20, logit(0.8), 0    # surely something, a couch
        cell[85] = 1
        couch, = models.outlined(outputs, SIZE, 640, 0.45)
        self.assertEqual((couch["label"], couch["score"]), ("couch", 0.8))
        self.near(couch["box"], [140 / 640, 76 / 360, 200 / 640, 200 / 360])
        outline = np.array(couch["outline"])
        self.near(outline.min(axis=0), [160 / 640, 80 / 360], 0.02)
        self.near(outline.max(axis=0), [320 / 640, 240 / 360], 0.02)
        self.assertLessEqual(len(outline), 30)

    def test_depth_is_00_near_and_ff_far(self):
        output = np.full((256, 320, 1), -3, np.float32)         # far
        output[:, :160] = 3                                     # near, on the left
        depth = models.measured(output)
        cells = bytes.fromhex(depth["cells"])
        self.assertEqual((depth["columns"], depth["rows"], len(cells)), (32, 18, 32 * 18))
        self.assertEqual((cells[0], cells[31]), (0, 255))

    def test_a_preview_is_the_frame_in_blocks(self):
        frame = np.zeros((360, 640, 3), np.uint8)
        frame[:20, 20:40] = (255, 170, 0)                       # the second pixel of the first row
        pixels = camera.Real.preview(None, frame)
        self.assertEqual((len(pixels), pixels[:9]), (32 * 18 * 3, "000fa0000"))

    def test_overlapping_boxes_are_one(self):
        boxes = np.array([[0, 0, 10, 10], [1, 0, 11, 10], [50, 50, 60, 60]], np.float32)
        self.assertEqual(list(models.apart(boxes, np.array([0.5, 0.9, 0.7]))), [1, 2])


if __name__ == "__main__":
    unittest.main()
