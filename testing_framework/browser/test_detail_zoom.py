"""Exercise wheel zoom on the full-size image in a real browser."""

import pytest
from playwright.sync_api import Locator, Page, expect


@pytest.fixture
def detail_image(page: Page, frontend_url: str) -> Locator:
    """Mount the production detail viewer with a local image."""
    page.route("https://fonts.googleapis.com/**", lambda route: route.abort())
    page.route("https://fonts.gstatic.com/**", lambda route: route.abort())
    page.route(
        "**/api/query*",
        lambda route: route.fulfill(json={"imageIds": [], "nextCursor": None}),
    )
    page.goto(frontend_url)
    page.evaluate(
        """async () => {
            const viewer = document.createElement("large-artifact-display");
            viewer.type = "image";
            const canvas = document.createElement("canvas");
            canvas.width = 800;
            canvas.height = 600;
            viewer.sourceUrl = canvas.toDataURL();
            document.querySelector("#main").replaceChildren(viewer);
            await viewer.updateComplete;
            await viewer.shadowRoot.querySelector("img").decode();
        }"""
    )
    return page.locator("large-artifact-display img")


def wheel(
    image: Locator, delta: int, *, ctrl: bool = False, x: float = 0.4
) -> bool:
    """Return whether the viewer consumed a wheel event over the panel."""
    return image.evaluate(
        """(image, {delta, ctrl, x}) => {
            const root = image.getRootNode();
            const panel = root.getElementById("media_container");
            const box = panel.getBoundingClientRect();
            return !image.dispatchEvent(new WheelEvent("wheel", {
                bubbles: true, cancelable: true, deltaY: delta, ctrlKey: ctrl,
                clientX: box.left + x * box.width,
                clientY: box.top + 0.3 * box.height
            }));
        }""",
        {"delta": delta, "ctrl": ctrl, "x": x},
    )


def test_zoom_at_pointer_and_return_to_fit(detail_image: Locator) -> None:
    """Keep the same image point under the pointer while zooming."""
    original = detail_image.bounding_box()
    assert original
    x = original["x"] + original["width"] * 0.4
    y = original["y"] + original["height"] * 0.3
    assert not wheel(detail_image, 100)
    assert not wheel(detail_image, -100, ctrl=True)
    assert wheel(detail_image, -100)
    zoomed = detail_image.bounding_box()
    assert zoomed and zoomed["width"] > original["width"]
    assert zoomed["x"] + 0.4 * zoomed["width"] == pytest.approx(x, abs=1)
    assert zoomed["y"] + 0.3 * zoomed["height"] == pytest.approx(y, abs=1)
    assert wheel(detail_image, 1000)
    assert detail_image.bounding_box() == pytest.approx(original, abs=1)


def test_new_image_starts_fitted(detail_image: Locator) -> None:
    """Do not carry magnification over to the next image."""
    original = detail_image.bounding_box()
    assert original
    assert wheel(detail_image, -2000)
    assert not wheel(detail_image, -100)
    detail_image.evaluate(
        """async image => {
            const viewer = image.getRootNode().host;
            viewer.sourceUrl = image.src + "#next";
            await viewer.updateComplete;
        }"""
    )
    assert detail_image.bounding_box() == pytest.approx(original, abs=1)


def test_rotation_restores_fit(page: Page, detail_image: Locator) -> None:
    """A magnified edge should not leave the photo offscreen after rotation."""
    page.set_viewport_size({"width": 390, "height": 844})
    page.evaluate("() => new Promise(requestAnimationFrame)")
    assert wheel(detail_image, -2000, x=0.05)
    expect(detail_image).not_to_have_css("transform", "none")
    page.set_viewport_size({"width": 1280, "height": 800})
    expect(detail_image).to_have_css("transform", "none")
    # The new landscape layout leaves empty space beside the picture.
    assert not wheel(detail_image, -100, x=0.05)
