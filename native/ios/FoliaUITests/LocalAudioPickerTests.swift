import XCTest

final class LocalAudioPickerTests: XCTestCase {
    @MainActor
    func testSelectPlayAndPauseFromFiles() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let picker = app.buttons["pick-audio"]
        XCTAssertTrue(picker.waitForExistence(timeout: 15))
        picker.tap()

        // Files exposes the selectable document as a cell. Browse may restore
        // the app folder directly, so don't assume it opens the Locations list.
        selectFixture(in: app)

        let track = app.staticTexts["track-name"]
        XCTAssertTrue(track.waitForExistence(timeout: 8))
        XCTAssertEqual(track.label, "FoliaSmoke.wav")
        let toggle = app.buttons["playback-toggle"]
        let clock = app.staticTexts["playback-clock"]
        XCTAssertEqual(clock.label, "0:00 / 0:20")
        toggle.tap()
        let advanced = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label != %@", "0:00 / 0:20"), object: clock)
        wait(for: [advanced], timeout: 8)
        toggle.tap()
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "identifier == %@ AND label == %@", "playback-toggle", "Play")).firstMatch.waitForExistence(timeout: 5))

        picker.tap()
        let cancel = app.buttons["Cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 5))
        cancel.tap()
        XCTAssertTrue(track.waitForExistence(timeout: 5))
        XCTAssertEqual(track.label, "FoliaSmoke.wav")
    }

    @MainActor
    func testSavePlaylistAndReopenAfterRelaunch() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let save = app.buttons["replace-saved-playlist"]
        makeVisible(save, in: app)
        save.tap()
        selectFixture(in: app)

        let review = app.staticTexts["review-saved-playlist"]
        if !review.waitForExistence(timeout: 2) {
            let openFiles = app.buttons["Open"].firstMatch
            XCTAssertTrue(openFiles.waitForExistence(timeout: 8), "Files did not expose a selection confirmation")
            openFiles.tap()
        }
        makeVisible(review, in: app)
        let notice = app.staticTexts["saved-playlist-notice"]
        XCTAssertFalse(notice.exists, "Picking alone must not save or replace the playlist")
        let confirm = app.buttons["confirm-save-playlist"]
        makeVisible(confirm, in: app)
        confirm.tap()
        makeVisible(notice, in: app)
        XCTAssertEqual(notice.label, "Local playlist saved on this device.")
        app.terminate()
        app.launch()

        let reopen = app.buttons["open-saved-playlist"]
        makeVisible(reopen, in: app)
        reopen.tap()
        let track = app.staticTexts["track-name"]
        makeVisible(track, in: app, towardTop: true)
        XCTAssertEqual(track.label, "FoliaSmoke.wav")
        let toggle = app.buttons["playback-toggle"]
        let clock = app.staticTexts["playback-clock"]
        XCTAssertEqual(clock.label, "0:00 / 0:20")
        toggle.tap()
        let advanced = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label != %@", "0:00 / 0:20"),
                                                object: clock)
        wait(for: [advanced], timeout: 8)
        toggle.tap()

        let clear = app.buttons["clear-saved-playlist"]
        makeVisible(clear, in: app)
        clear.tap()
        let confirmClear = app.buttons["Clear playlist"].firstMatch
        XCTAssertTrue(confirmClear.waitForExistence(timeout: 8))
        confirmClear.tap()
        makeVisible(notice, in: app)
        XCTAssertEqual(notice.label, "Saved playlist cleared.")
        app.terminate()
        app.launch()
        makeVisible(reopen, in: app)
        reopen.tap()
        makeVisible(notice, in: app)
        XCTAssertEqual(notice.label, "There is no saved local playlist yet.")
        XCTAssertFalse(track.exists)
    }

    @MainActor
    func testReleaseNotesMatchInstalledVersion() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let footer = app.staticTexts["installed-version"]
        makeVisible(footer, in: app)
        let installed = footer.label
        XCTAssertTrue(installed.hasPrefix("Folia "))
        let version = String(installed.dropFirst("Folia ".count))
        let entry = app.buttons["version-updates"]
        makeVisible(entry, in: app)
        entry.tap()

        let heading = app.staticTexts["version-notes-installed"]
        XCTAssertTrue(heading.waitForExistence(timeout: 8))
        XCTAssertEqual(heading.label, "v\(version)")
        if version == "0.0.1" || version == "0.0.1-dev.1" {
            let item = app.staticTexts["version-notes-topic-3"]
            makeVisible(item, in: app)
            XCTAssertEqual(item.label.lowercased(), "authorized navidrome libraries")
        } else {
            XCTAssertTrue(app.staticTexts["No release notes are bundled for this installed version."].exists)
        }
        app.buttons["Close"].tap()
        XCTAssertTrue(entry.waitForExistence(timeout: 5))
    }

    @MainActor
    private func selectFixture(in app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        let wav = app.cells["FoliaSmoke, wav"].firstMatch
        let browse = app.buttons["Browse"].firstMatch
        let local = app.cells["DOC.sidebar.item.On My iPhone"].firstMatch
        let folia = app.cells.matching(NSPredicate(
            format: "identifier == %@ OR label == %@ OR label BEGINSWITH %@",
            "Folia", "Folia", "Folia,"
        )).firstMatch
        let alreadyInside = app.buttons["Folia, Actions Menu"].firstMatch
        let deadline = Date().addingTimeInterval(30)
        var openedBrowse = false, openedLocation = false, openedFolder = false
        while Date() < deadline {
            // Files may restore directly to Folia, including after choosing On My iPhone.
            // Always re-check the target file first before assuming an intermediate screen.
            if wav.exists && wav.isHittable { wav.tap(); return }
            if !openedLocation && local.exists && local.isHittable {
                openedLocation = true
                local.tap()
            } else if !openedFolder && folia.exists && folia.isHittable {
                openedFolder = true
                folia.tap()
            } else if !openedBrowse && !openedLocation && !openedFolder &&
                        !alreadyInside.exists && browse.exists && browse.isHittable {
                openedBrowse = true
                browse.tap()
            } else {
                Thread.sleep(forTimeInterval: 0.25)
            }
        }
        XCTFail("Files did not expose the generated WAV in the Folia folder", file: file, line: line)
    }

    @MainActor
    private func makeVisible(_ element: XCUIElement, in app: XCUIApplication, towardTop: Bool = false) {
        for _ in 0..<4 {
            if element.waitForExistence(timeout: 2), element.isHittable { return }
            if towardTop { app.swipeDown() } else { app.swipeUp() }
        }
        XCTAssertTrue(element.exists && element.isHittable)
    }
}
