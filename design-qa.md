<!-- 作者：DBAA-LCT｜Teams emoji picker -->
# Teams emoji picker

Compared the supplied Teams capture and the WeChat simulator's open module picker side by side. Both panels were normalized to a width of 298 pixels. The mobile capture excludes the sheet heading and device chrome.

- The first comparison exposed a visible gallery scrollbar and a sparse recent-only landing state. The revised capture hides the scrollbar and opens on the faces category, with recent choices available through the clock icon.
- The revised panel shows six columns of similarly sized Fluent images, with the initial rows following the Teams reference. The white canvas, gray search field, purple underline, and bottom row of Fluent category icons are visible at the target mobile width.
- Intentional differences include the narrower mobile sheet, the use of the publicly released Fluent artwork, and the emoji-only tab set. The public grinning face fills the second slot, which Teams labels Happy face.
- Simulator interaction checks loaded 48 then 96 tiles, switched to gestures with waving hand first, and returned 14 results for a Chinese search for 猫. The UI suite passed 221 tests.

Final result: passed
