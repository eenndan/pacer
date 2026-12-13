# THE TEST SUITE: every CTest registration, and the few properties that are not the default.
#
# ADDING A PYTHON TEST NEEDS NO EDIT HERE. Every tests/test_*.py is registered under its own name
# by the glob below and runs as `python tests/<file>.py`, with QT_QPA_PLATFORM=offscreen and the
# deployed bindings on PYTHONPATH. Name a test in THE EXCEPTIONS TABLE only when it needs something
# else. Its "why" belongs in its own module docstring; the per-test notes this file carried until
# 2026-09-24 are kept verbatim in registration-notes.md (history: nobody adding a test edits it).

# ---- C++: one Catch2 executable per test file --------------------------------------------------
macro(add_pacer_test name)
    add_executable(${name} ${name}.cpp)
    target_link_libraries(${name} PRIVATE ${ARGN} Catch2::Catch2WithMain)
    add_test(NAME ${name} COMMAND ${name})
    set_property(TARGET ${name} PROPERTY FOLDER "tests")
    list(APPEND _pacer_cpp_tests ${name})  # the hang-dump loop at the end skips these
endmacro()

add_pacer_test(test_coordinate_system pacer::geometry)
add_pacer_test(test_ops             pacer::geometry)
add_pacer_test(test_geometry        pacer::geometry)
add_pacer_test(test_laps            pacer::laps)
# SequentialGPSSource chapter-seam chaining (no payload dropped at the boundary) + the
# Seek-before-first-payload clamp, driven through in-memory stub RawGPSSources. Its hostile-input
# cases (a metadata track claiming decades, a damaged camera-name byte) mutate a COPY of a bundled
# clip at run time, so they get the samples directory.
add_pacer_test(test_gps_source      pacer::gps-source)
target_compile_definitions(test_gps_source PRIVATE
    PACER_GPMF_SAMPLES="${CMAKE_SOURCE_DIR}/3rdparty/gpmf-parser/samples")

# ---- Python ------------------------------------------------------------------------------------
# REQUIRED: the build needs the interpreter anyway (bindings codegen; the root CMakeLists pins it
# to the pixi env), so a machine without one fails the configure loudly instead of silently
# dropping every Python test from the suite.
find_package(Python REQUIRED COMPONENTS Interpreter)

# ================================== THE EXCEPTIONS TABLE ==================================
# ENVIRONMENT. The default suits a new test: QT_QPA_PLATFORM=offscreen, and PYTHONPATH pointing at
# the in-tree bindings package, so a test imports exactly what this build wrote there. A run without
# it gets the same files: the build deploys the whole package into site-packages, where it outranks
# the C++ source dir pacer/ (tests/test_bindings_import.py). Neither costs a test that does not use
# it. These name the tests whose environment differs.
#
# No offscreen platform (the test imports no Qt):
set(_no_qt
    test_app_support_jail test_camera_support test_chapter_timeline test_chapters test_ci_shards
    test_data_quality test_demo test_export_data test_export_disclosures test_fit_start_line
    test_gapfill test_gearing test_geometry_bindings test_gmeter test_gps_source_bindings
    test_imu_orientation test_ingest_equivalence test_landing_page test_lap_time_axis
    test_lap_timing test_laps_bindings test_layering test_load_internals test_parallel_suite
    test_prefs test_provenance test_reference test_rotation test_scrub_conversion
    test_sector_integrity test_session_pure test_sidecar test_slow_checks test_temp_isolation
    test_timeline test_track_db test_track_match test_version)
# No PYTHONPATH (the test imports no pacer):
set(_no_bindings
    test_app_support_jail test_camera_support test_chart_instruments test_ci_shards test_contrast
    test_data_quality test_demo test_export_pill_budget test_gearing test_glyph_vocabulary
    test_landing_page test_layering test_map_fit test_parallel_suite test_prefs
    test_slow_checks test_temp_isolation test_timeline test_track_match test_version)
# + PACER_NO_MEDIA=1, the production widget tree over an inert media triplet (studio/player_pane.py):
set(_no_media
    test_chart_instruments test_command_palette test_demo_session test_load_lifecycle test_marks
    test_media_clock test_playback_rate test_provenance_panel test_quality_chip_trust
    test_quality_strip test_session_log test_synth_gopro test_welcome_first_touch)
# + PACER_CTEST_COMMAND / PACER_CTEST_DIR, for a test that lists this build's own registrations:
set(_ctest test_app_support_jail test_bundles test_ci_shards test_footage_checks
    test_parallel_suite)
#
# COST. ctest starts the highest COST first, but a FRESH build dir — every CI run, every new
# worktree — has no measured costs, so it ran in registration order and the slowest suites started
# last (CI's test step: 320 s against a 246 s floor, 2026-09-23). Seconds, measured on the dev Mac
# in ONE `pixi run test` at -j4 on 2026-09-25 (165 registrations, 281 s, load ~3). It re-ranks
# test_central_view_realqt above test_export_video — CI's slowest suite bar the soak (95-157 s),
# which was costed below it — and adds two suites that had no COST: test_quality_chip_trust, which
# started, and so finished, 154th-155th of 157 in CI (41-44 s there), and test_export_pipeline (#412,
# 46-53 s in CI). test_export_video lost its VideoToolbox checks to registrations of their own. The
# footage checks (100) and the soaks (200) sit above these on purpose; their functions below say
# why, and where they are skipped, starting first costs a second. test_stats_ideal (60) left the
# table when its sweep stopped building a page per draw (GATES-3: 54 s -> 3 s alone, load ~8).
# test_truth_matrix (TRUTH-1): 7.8 s alone under ctest on 2026-09-29, load ~5 — nine synthetic
# recordings, so it starts ahead of the one-second suites.
# Re-checked 2026-09-30 (PROCESS-2, 184 registrations) in one `pixi run test-fast -j2` at load 7-10
# (182 run, 408 s): every plain registration of 17 s or more had a COST but test_debrief_lands_right
# (22.7 s). It joins, with the three first-open suites the 2026-09-28 review timed at 17.6-21.0 s
# (test_debrief_landing, test_design_system, test_plan_in_reach; 11-12 s in that run). Their values
# are that run's seconds over its median ratio to the costed suites it also timed (0.78, range
# 0.40-1.54), so they rank on the 09-25 scale rather than a loaded run's.
# In CI (since 2026-12-13) each shard's plan step seeds the fresh build's ctest cost data from
# tests/ci_costs.txt (`_ci_shards.py plan --seed-ctest-order`): ctest uses that for every
# registration WITHOUT a COST here, so this table still orders its own entries there.
set(_cost
    test_export_pipeline 58  test_central_view_realqt 55  test_pb_toast 55  test_export_e2e 40
    test_export_video 38  test_charts_header_budget 33  test_debrief_lands_right 29
    test_load_lifecycle 29  test_export_pill_budget 27  test_first_run_path 19
    test_quality_chip_trust 18  test_debrief_landing 16  test_stats 16  test_design_system 15
    test_plan_in_reach 14  test_truth_matrix 8)
#
# TIMEOUT. The suite tasks give every registration `--timeout 60` (pyproject.toml); these get more.
# The rule (2026-11-29): four times the registration's slowest time in green CI runs, floor 60 s,
# rounded up to the next of 120 / 240 / 480, and never above 480 (the ceiling every test had
# before, which the job's 35-minute limit is sized around: .github/workflows/ci.yml). Measured over
# the 39 green CI runs of 2026-11-21 to 11-28 and the 9 of 11-28/29 (macos-15, 3 cores, -j4), the
# larger of the two: eight registrations moved up a tier between the windows (a week of PRs slows
# a test), so the slowest run sets the tier. ~120 registrations never passed 15 s and keep the
# default; a hang among them now costs 60 s, not 480. A NEW TEST that takes over
# 15 s in CI joins the list its own p99 x 4 names, in the PR that adds it — a timeout at 60 s
# with the test still making progress (its hang dump shows it moving) is that, not a hang.
# videotoolbox.test_the_relay_… runs only on real hardware, so CI never timed it: it keeps 480.
set(_timeout_120
    test_app_chrome test_app_support_jail test_chart_axis_legibility test_coaching_docked_page
    test_contrast test_copy_cluster test_corner_compare_reads_the_corner test_design_system
    test_export_compare test_export_menu_entry test_export_pickers test_export_watchdog
    test_first_launch_says_so test_focus_forward_in_time test_focus_list_follows test_frame_step
    test_grid_and_timing_guards test_ideal_sample_table test_lap_table_affordances test_layering
    test_library test_library_truth test_load_affordances test_load_failure test_plan_in_reach
    test_player_seek_present test_quickest_sector_compares test_report_front test_sync_truth
    test_truth_matrix)
set(_timeout_240
    test_charts_header_budget test_compare_pass_clips test_corners test_cross_reference
    test_debrief_compares_the_corner test_degraded_first_open test_dialog_census
    test_export_pill_budget test_focus_cues test_footage_checks test_golden_synthetic
    test_inline_styles test_lap_table_columns test_load_lifecycle test_pb_compare
    test_quality_chip_trust test_quickest_strips_and_compares test_synth_gopro
    test_two_cameras_one_heat test_welcome_first_touch test_whole_recording_doors)
set(_timeout_480
    test_central_view_realqt test_coaching test_coaching_panel_layout test_debrief_landing
    test_debrief_lands_right test_every_session_says_where_it_stands test_export_broadcast
    test_export_corner_cards test_export_e2e test_export_gates test_export_ghost
    test_export_level_gap test_export_pass test_export_pass_compare test_export_pipeline
    test_export_video test_first_run_path test_focus_list test_fullscreen_readout
    test_lap_column_width test_measured_figures test_pass_loop test_pb_toast test_quickest_passes test_quickest_sectors test_race_controller test_stats
    test_video_view_compare
    videotoolbox.test_the_relay_turns_itself_on_over_the_hardware_decode_and_paints_the_serial_frames)
# ==========================================================================================

# A name in the table that is not a tests/test_*.py would silently configure nothing: fail instead.
foreach(_name IN LISTS _no_qt _no_bindings _no_media _ctest)
    if(NOT EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/${_name}.py)
        message(FATAL_ERROR "tests/CMakeLists.txt names ${_name} in its exceptions table, but "
                            "there is no tests/${_name}.py — remove or rename the entry")
    endif()
endforeach()

file(GLOB _pytests CONFIGURE_DEPENDS ${CMAKE_CURRENT_SOURCE_DIR}/test_*.py)
foreach(_path IN LISTS _pytests)
    get_filename_component(_name ${_path} NAME_WE)
    add_test(NAME ${_name} COMMAND ${Python_EXECUTABLE} ${_path})
    set(_env "")
    if(NOT "${_name}" IN_LIST _no_qt)
        list(APPEND _env "QT_QPA_PLATFORM=offscreen")
    endif()
    if("${_name}" IN_LIST _no_media)
        list(APPEND _env "PACER_NO_MEDIA=1")
    endif()
    if(NOT "${_name}" IN_LIST _no_bindings)
        list(APPEND _env "PYTHONPATH=${CMAKE_SOURCE_DIR}/bindings/pacer")
    endif()
    if("${_name}" IN_LIST _ctest)
        list(APPEND _env "PACER_CTEST_COMMAND=${CMAKE_CTEST_COMMAND}"
                         "PACER_CTEST_DIR=${CMAKE_BINARY_DIR}")
    endif()
    if(_env)
        set_tests_properties(${_name} PROPERTIES ENVIRONMENT "${_env}")
    endif()
endforeach()
while(_cost)
    list(POP_FRONT _cost _name _secs)
    set_tests_properties(${_name} PROPERTIES COST ${_secs})
endwhile()

# ---- BUNDLES -----------------------------------------------------------------------------------
# Small test files run several to a process, so the interpreter + numpy + bindings (+ Qt) start is
# paid once per bundle, not once per file (tests/_bundle.py; the lists and the rule for joining
# one: tests/bundles.txt). `bundle.<name>` runs `python tests/_bundle.py <name>`. Each member keeps
# the registration the glob above gave it, LABELS bundled: the suite tasks run `-LE bundled`, so
# there it runs once, inside its bundle, while `ctest -R '^test_x$'` still runs it alone (no member
# is named by test-core's or test-ciworld's `-R`: the rule for joining forbids it, so those tasks
# select what they did). LABELS bundle. ENVIRONMENT: the default above; a member needs no other
# (the rule). TIMEOUT 120: the slowest bundle is ~11 s alone on the dev Mac, CI runs up to 2.5x
# slower, and four times that is 110 s — the rule of the TIMEOUT table, before CI has timed one;
# the hang dump fires at 108 s of it (tests/_hang_dump.py `deadlines`). COST 10: it starts ahead
# of the one-second suites in a fresh build dir. tests/test_bundles.py holds it.
file(STRINGS ${CMAKE_CURRENT_SOURCE_DIR}/bundles.txt _bundle_lines REGEX "^[^#]")
# an edit to the list re-runs the configure, as a new test file does for the glob
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS
             ${CMAKE_CURRENT_SOURCE_DIR}/bundles.txt)
set(_bundles "")
foreach(_line IN LISTS _bundle_lines)
    if(_line MATCHES "^([a-z0-9_]+):$")
        set(_bundle ${CMAKE_MATCH_1})
        list(APPEND _bundles ${_bundle})
        add_test(NAME bundle.${_bundle}
                 COMMAND ${Python_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/_bundle.py ${_bundle})
        set_tests_properties(bundle.${_bundle} PROPERTIES
                             LABELS bundle
                             TIMEOUT 120
                             COST 10
                             ENVIRONMENT "QT_QPA_PLATFORM=offscreen;PYTHONPATH=${CMAKE_SOURCE_DIR}/bindings/pacer")
    elseif(_line MATCHES "^[ ]+(test_[a-z0-9_]+)$")
        set(_member ${CMAKE_MATCH_1})
        if(NOT EXISTS ${CMAKE_CURRENT_SOURCE_DIR}/${_member}.py)
            message(FATAL_ERROR "tests/bundles.txt lists ${_member} in ${_bundle}, but there "
                                "is no tests/${_member}.py — remove or rename the entry")
        endif()
        set_tests_properties(${_member} PROPERTIES LABELS bundled)
    elseif(NOT _line MATCHES "^[ ]*$")
        message(FATAL_ERROR "tests/bundles.txt: neither `<bundle>:` nor an indented test file: "
                            "'${_line}'")
    endif()
endforeach()

# ---- REAL-FOOTAGE CHECKS (G1) ------------------------------------------------------------------
# One registration per check, `footage.<check>`, running `<file>.py --footage <check>`: without its
# recording a check exits 77 and CTest reports it SKIPPED by name, not passed (CI has no footage).
# The mechanism is tests/_footage.py; a file's FOOTAGE_CHECKS and these lines are held one to one by
# test_footage_checks. LABELS: `pixi run test-footage` runs exactly these. TIMEOUT: one check loads
# several multi-GB recordings, far past the suite's --timeout. RESOURCE_LOCK: they are the
# ffmpeg-heavy ones, so they run one at a time, beside the light suites. COST: that one-at-a-time
# chain (~140-180 s on the dev Mac) is the suite's critical path unless it starts at once.
function(add_footage_test file check)
    add_test(NAME footage.${check}
             COMMAND ${Python_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/${file}.py --footage ${check})
    set_tests_properties(footage.${check} PROPERTIES
                         SKIP_RETURN_CODE 77
                         LABELS footage
                         RESOURCE_LOCK footage
                         TIMEOUT 3600
                         COST 100
                         ENVIRONMENT "QT_QPA_PLATFORM=offscreen;PYTHONPATH=${CMAKE_SOURCE_DIR}/bindings/pacer")
endfunction()

add_footage_test(test_rainbow_map test_pedal_mode_paints_the_chart_band)
add_footage_test(test_video_view_compare test_real_media_pane_b_is_reference_at_lap_start)
add_footage_test(test_driving test_pedal_band_holds_each_braking_zone_whole)
add_footage_test(test_export_video test_real_render_smoke_if_ffmpeg_and_media)
add_footage_test(test_export_video test_real_chaptered_non_first_chapter_render_if_media)
add_footage_test(test_export_video test_real_render_quality_levels_if_media)
add_footage_test(test_ideal_sample_table test_the_table_still_matches_the_app)
add_footage_test(test_measured_figures test_the_coaching_tables_match_the_footage)
# One per lap set of the coaching tables, each skipped alone without its own recording, so one
# recording on disk still re-measures its rows (tests/test_measured_figures.py says why).
add_footage_test(test_measured_figures test_the_coaching_rows_of_0068_match_the_footage)
add_footage_test(test_measured_figures test_the_coaching_rows_of_0064_match_the_footage)
add_footage_test(test_measured_figures test_the_coaching_rows_of_0068_chapter_1_match_the_footage)
add_footage_test(test_measured_figures test_the_coaching_rows_of_0068_chapter_2_match_the_footage)
add_footage_test(test_measured_figures test_the_coaching_rows_of_0064_chapter_1_match_the_footage)
add_footage_test(test_measured_figures test_the_coaching_rows_of_0064_chapter_2_match_the_footage)
add_footage_test(test_measured_figures test_the_coaching_rows_of_0064_chapter_3_match_the_footage)
add_footage_test(test_measured_figures test_the_coaching_rows_of_0065_match_the_footage)
add_footage_test(test_measured_figures test_the_coaching_rows_of_0067_match_the_footage)
add_footage_test(test_measured_figures test_the_brake_habit_table_matches_the_footage)
# The same split for every other table but focus.py's two-session one: one per lap set, and the
# all-sets one above or below kept only where its prose needs every set (`_split_tables` says why).
add_footage_test(test_measured_figures test_the_brake_habit_rows_of_0068_match_the_footage)
add_footage_test(test_measured_figures test_the_brake_habit_rows_of_0064_match_the_footage)
add_footage_test(test_measured_figures test_the_braking_direction_rows_of_0068_match_the_footage)
add_footage_test(test_measured_figures test_the_braking_direction_rows_of_0064_match_the_footage)
add_footage_test(test_measured_figures test_the_braking_direction_rows_of_0065_match_the_footage)
add_footage_test(test_measured_figures test_the_braking_direction_rows_of_0067_match_the_footage)
add_footage_test(test_measured_figures test_the_beat_rate_rows_of_Sandown_3h_1_chapter_match_the_footage)
add_footage_test(test_measured_figures test_the_beat_rate_rows_of_Sandown_3h_3_chapters_match_the_footage)
add_footage_test(test_measured_figures test_the_beat_rate_rows_of_SD_19_09_1_chapter_match_the_footage)
add_footage_test(test_measured_figures test_the_beat_rate_rows_of_SD_19_09_2_chapters_match_the_footage)
add_footage_test(test_measured_figures test_the_beat_rate_rows_of_SD_30_08_match_the_footage)
add_footage_test(test_measured_figures test_the_beat_rate_rows_of_MK_18_09_1_chapter_match_the_footage)
add_footage_test(test_measured_figures test_the_beat_rate_rows_of_MK_18_09_2_chapters_match_the_footage)
add_footage_test(test_measured_figures test_the_focus_tables_match_the_footage)
add_footage_test(test_measured_figures test_the_floor_table_matches_the_footage)
add_footage_test(test_measured_figures test_the_floor_rows_of_Sandown_3h_1_chapter_match_the_footage)
add_footage_test(test_measured_figures test_the_floor_rows_of_Sandown_3h_3_chapters_match_the_footage)
add_footage_test(test_measured_figures test_the_floor_rows_of_SD_19_09_1_chapter_match_the_footage)
add_footage_test(test_measured_figures test_the_floor_rows_of_SD_19_09_2_chapters_match_the_footage)
add_footage_test(test_measured_figures test_the_floor_rows_of_SD_30_08_match_the_footage)
add_footage_test(test_measured_figures test_the_floor_rows_of_MK_18_09_1_chapter_match_the_footage)
add_footage_test(test_measured_figures test_the_floor_rows_of_MK_18_09_2_chapters_match_the_footage)
add_footage_test(test_measured_figures test_the_refusal_record_rows_of_0068_match_the_footage)
add_footage_test(test_measured_figures test_the_refusal_record_rows_of_0064_match_the_footage)
add_footage_test(test_validate_wallclock accuracy_mk)
add_footage_test(test_focus_list test_two_sandown_sessions_reach_a_verdict_from_the_debrief)

# ---- SOAKS -------------------------------------------------------------------------------------
# A probabilistic check too slow for every PR, whose root cause a fast deterministic guard in the
# same file already names. `soak.<check>` runs `<file>.py --soak <check>` and really runs only where
# PACER_SOAK=1 — `pixi run test-soak` (LABELS soak), and CI on pushes to main and on tags. Anywhere
# else it exits 77 and CTest reports it SKIPPED by name, not passed. COST: when one does run it is
# the longest test in the suite. TIMEOUT: a ceiling over its subprocesses' own 600 s bounds.
function(add_soak_test file check)
    add_test(NAME soak.${check}
             COMMAND ${Python_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/${file}.py --soak ${check})
    set_tests_properties(soak.${check} PROPERTIES
                         SKIP_RETURN_CODE 77
                         LABELS soak
                         TIMEOUT 900
                         COST 200
                         ENVIRONMENT "QT_QPA_PLATFORM=offscreen;PYTHONPATH=${CMAKE_SOURCE_DIR}/bindings/pacer")
endfunction()

add_soak_test(test_compare_lifecycle test_toggle_compare_repeatedly_does_not_crash)

# ---- SLOW CHECKS -------------------------------------------------------------------------------
# A RE-MEASUREMENT that takes minutes, never a behaviour guard: the three the owner ruled off the
# pull-request path on 2026-12-13 — or an exhaustive sweep's whole matrix, whose per-PR cut stays
# in its file (the sweep rule: tests/README.md; tests/_slow.py says which). The soak's mechanism
# exactly: `slow.<check>` runs `<file>.py --slow <check>` and really runs only where PACER_SLOW=1 —
# `pixi run test-slow` (LABELS slow), and CI on pushes to main, tags, manual runs and the weekly
# schedule. Anywhere else it exits 77 and CTest reports it SKIPPED by name, not passed. A file's
# SLOW_CHECKS and these lines are held one to one by test_slow_checks. COST: when one runs it is
# among the longest, so it starts first. TIMEOUT: the 480 s ceiling of the slowest tier.
function(add_slow_test file check)
    add_test(NAME slow.${check}
             COMMAND ${Python_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/${file}.py --slow ${check})
    set_tests_properties(slow.${check} PROPERTIES
                         SKIP_RETURN_CODE 77
                         LABELS slow
                         TIMEOUT 480
                         COST 150
                         ENVIRONMENT "QT_QPA_PLATFORM=offscreen;PYTHONPATH=${CMAKE_SOURCE_DIR}/bindings/pacer")
endfunction()

add_slow_test(test_quickest_passes test_the_luck_term_is_what_the_probe_re_measures_on_a_small_seed_set)
add_slow_test(test_measured_figures test_the_clip_refusals_are_their_probe_s_figures)
add_slow_test(test_measured_figures test_the_motion_refusal_is_its_probe_s_figures)
add_slow_test(test_measured_figures test_the_story_refusals_are_their_probe_s_figures)
add_slow_test(test_measured_figures test_the_corner_refusals_are_their_probe_s_figures)
add_slow_test(test_lap_column_width test_the_column_opens_at_one_width_per_window_size_over_the_whole_sweep)
add_slow_test(test_quickest_sectors test_lines_keep_the_strip_every_word_and_every_row_reachable_over_every_window)
add_slow_test(test_export_broadcast test_every_frame_the_dialog_offers_lays_out_clear_and_safe_on_every_dialog_frame)
add_slow_test(test_export_level_gap test_broadcast_extras_and_the_best_lap_are_byte_identical_in_both_palettes)
add_slow_test(test_export_pill_budget test_no_run_paints_outside_its_pill_over_the_whole_sweep)
add_slow_test(test_export_pass test_every_export_opens_on_the_frame_showing_at_its_start_from_every_start)
add_slow_test(test_coaching test_every_corner_the_theme_names_is_on_the_headlines_shortlist_over_every_seed)
add_slow_test(test_pb_toast test_the_toast_never_lands_on_panel_chrome_at_every_size)
add_slow_test(test_pb_toast test_the_toast_does_not_cover_the_row_it_is_announcing_at_every_size)

# ---- VIDEOTOOLBOX CHECKS (HEALTH-4) ------------------------------------------------------------
# The export paths that run through VideoToolbox — h264_videotoolbox, the ProRes VideoToolbox
# encoder, and the decode relay that turns itself on over `-hwaccel videotoolbox`. CI's macos-15 runner
# opens both sessions and runs five (the hardware-relay check is real-hardware only:
# test_export_pipeline.py); its macos-14 runner opened no H.264 session and reported the
# 4 checks that need one SKIPPED (tests/README.md). `videotoolbox.<check>` runs `<file>.py --videotoolbox <check>`: without the
# session it needs it exits 77 and CTest reports it SKIPPED by name (tests/_videotoolbox.py), where
# it used to return early and report PASSED. On the dev Mac all six run, in `test-fast` as well as
# `test`. A file's VIDEOTOOLBOX_CHECKS and these lines are held one to one by
# test_videotoolbox_checks.
function(add_videotoolbox_test file check)
    add_test(NAME videotoolbox.${check}
             COMMAND ${Python_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/${file}.py --videotoolbox ${check})
    set_tests_properties(videotoolbox.${check} PROPERTIES
                         SKIP_RETURN_CODE 77
                         LABELS videotoolbox
                         ENVIRONMENT "QT_QPA_PLATFORM=offscreen;PYTHONPATH=${CMAKE_SOURCE_DIR}/bindings/pacer")
endfunction()

add_videotoolbox_test(test_export_video test_real_videotoolbox_render_if_available)
add_videotoolbox_test(test_export_video test_a_slow_start_behind_videotoolbox_keeps_the_hardware_encode_if_available)
add_videotoolbox_test(test_export_video test_the_last_frame_and_the_audio_reach_the_end_on_videotoolbox)
add_videotoolbox_test(test_export_video test_the_videotoolbox_prores_alpha_round_trip_is_straight)
add_videotoolbox_test(test_export_video test_real_prores_overlay_on_videotoolbox_matches_the_prores_ks_fallback)
add_videotoolbox_test(test_export_pipeline test_the_relay_turns_itself_on_over_the_hardware_decode_and_paints_the_serial_frames)

# The TIMEOUT tiers of the exceptions table, applied once every registration exists (they name
# videotoolbox ones too). A name that is not a registration would silently time out at 60 s.
get_property(_pacer_registered_tests DIRECTORY PROPERTY TESTS)
foreach(_secs 120 240 480)
    foreach(_name IN LISTS _timeout_${_secs})
        if(NOT "${_name}" IN_LIST _pacer_registered_tests)
            message(FATAL_ERROR "tests/CMakeLists.txt gives ${_name} a ${_secs} s TIMEOUT, but no "
                                "registration has that name — remove or rename the entry")
        endif()
        set_tests_properties(${_name} PROPERTIES TIMEOUT ${_secs})
    endforeach()
endforeach()

# HANG DUMPS. Every Python registration prints the running test and every thread's stack to its log
# shortly before its timeout kills it, instead of only "***Timeout" (tests/_hang_dump.py). It gets
# tests/_site first on PYTHONPATH, whose sitecustomize.py arms the dump at interpreter start, and
# PACER_HANG_DUMP: its own TIMEOUT where it has one, else "ctest" (the running ctest's --timeout).
# C++ registrations have no Python to arm. Runs after every registration, so none is missed;
# test_parallel_suite holds it to every Python registration.
get_property(_pacer_registered_tests DIRECTORY PROPERTY TESTS)
foreach(_pacer_test IN LISTS _pacer_registered_tests)
    if("${_pacer_test}" IN_LIST _pacer_cpp_tests)
        continue()
    endif()
    get_test_property(${_pacer_test} TIMEOUT _secs)
    if(NOT _secs)
        set(_secs ctest)
    endif()
    set_property(TEST ${_pacer_test} APPEND PROPERTY ENVIRONMENT "PACER_HANG_DUMP=${_secs}")
    set_property(TEST ${_pacer_test} APPEND PROPERTY ENVIRONMENT_MODIFICATION
                 "PYTHONPATH=path_list_prepend:${CMAKE_CURRENT_SOURCE_DIR}/_site")
    # The synthetic-recording cache (studio/dev/synth_cache.py): each deterministic generation is
    # written once per build and copied after that, by every registration and its children.
    set_property(TEST ${_pacer_test} APPEND PROPERTY ENVIRONMENT
                 "PACER_TEST_CACHE=${CMAKE_BINARY_DIR}/test-cache")
    # No idle OpenBLAS pool (studio/__init__.py says why): a test file may import numpy before
    # studio, too late for the package to set it. Its pool spun in sched_yield beside every test
    # that loads a session: tests/test_coaching.py 87.6 -> 32.5 CPU s alone (2026-12-13), and each
    # child a test starts pays it again at import (2.4 -> 0.6 CPU s). tests/test_blas_pool.py.
    set_property(TEST ${_pacer_test} APPEND PROPERTY ENVIRONMENT "OPENBLAS_NUM_THREADS=1")
endforeach()

# KEEP THIS LAST. Every registration above runs with PACER_APP_SUPPORT_JAIL=1: the first store path
# any process in the test's tree resolves is a fresh temp dir (exported to its children, removed at
# exit), never ~/Library/Application Support/pacer — whether or not the test patched a seam. A test
# registered BELOW this loop misses it, and test_app_support_jail fails the build naming it.
get_property(_pacer_registered_tests DIRECTORY PROPERTY TESTS)
foreach(_pacer_test IN LISTS _pacer_registered_tests)
    set_property(TEST ${_pacer_test} APPEND PROPERTY ENVIRONMENT "PACER_APP_SUPPORT_JAIL=1")
endforeach()
