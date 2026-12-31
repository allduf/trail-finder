# Adds the real-iPhone test (RealIPhoneTests.swift, a test that runs inside the app) to a copy of the app's Xcode
# project on the build Mac, with a shared scheme "RealIPhone" that builds the app and the test. The app's own project in
# git (ios-app/) is never changed, so this test needs no new app build and changes nothing testers get.
# Run by .github/workflows/real-iphone.yml: ruby ios-test/add-test-target.rb ios-app/ios/App/App.xcodeproj ios-test/RealIPhoneTests.swift ios-test/HardSkiDay.swift
require "xcodeproj"

proj_path, *sources = ARGV
abort "usage: add-test-target.rb App.xcodeproj RealIPhoneTests.swift [more.swift]" unless proj_path && !sources.empty?
project = Xcodeproj::Project.open(proj_path)
app = project.targets.find { |t| t.name == "App" } or abort "no App target in #{proj_path}"
target_os = app.build_configurations.first.build_settings["IPHONEOS_DEPLOYMENT_TARGET"] || "16.2"

test = project.targets.find { |t| t.name == "RealIPhoneTests" } ||
       project.new_target(:unit_test_bundle, "RealIPhoneTests", :ios, target_os, nil, :swift)
group = project.main_group.find_subpath("RealIPhoneTests", true)
sources.each do |source|
  ref = group.files.find { |f| f.path == File.basename(source) } || group.new_reference(File.expand_path(source))
  test.source_build_phase.add_file_reference(ref, true)
end
test.add_dependency(app)
test.build_configurations.each do |c|
  s = c.build_settings
  s["PRODUCT_NAME"] = "RealIPhoneTests"
  s["TEST_HOST"] = "$(BUILT_PRODUCTS_DIR)/App.app/$(BUNDLE_EXECUTABLE_FOLDER_PATH)/App"
  s["BUNDLE_LOADER"] = "$(TEST_HOST)"
  s["PRODUCT_BUNDLE_IDENTIFIER"] = "com.allduf.trailfinder.realiphonetests"
  s["SWIFT_VERSION"] = "5.0"
  s["IPHONEOS_DEPLOYMENT_TARGET"] = target_os
  s["GENERATE_INFOPLIST_FILE"] = "YES"
  s["CODE_SIGN_STYLE"] = "Manual"
  s["TARGETED_DEVICE_FAMILY"] = "1,2"
end
project.save

scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(app)
scheme.add_build_target(test, false)
scheme.set_launch_target(app)
scheme.add_test_target(test)
scheme.test_action.build_configuration = "Debug"   # as Test Lab's own guide (MapLibre is a prebuilt, optimized framework either way)
scheme.save_as(proj_path, "RealIPhone", true)
puts "Added RealIPhoneTests and the RealIPhone scheme to #{proj_path}"
