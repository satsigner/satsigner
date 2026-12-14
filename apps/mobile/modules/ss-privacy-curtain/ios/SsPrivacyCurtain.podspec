require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'SsPrivacyCurtain'
  s.version        = package['version']
  s.summary        = 'Native privacy curtain for Satsigner'
  s.description    = 'Covers the window synchronously on app resign/background to prevent UI flash before PIN unlock.'
  s.license        = 'MIT'
  s.author         = 'Satsigner'
  s.homepage       = 'https://satsigner.com'
  s.platforms      = {
    :ios => '16.4'
  }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
