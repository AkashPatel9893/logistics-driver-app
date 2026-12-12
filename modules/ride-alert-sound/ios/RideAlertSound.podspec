Pod::Spec.new do |s|
  s.name           = 'RideAlertSound'
  s.version        = '0.1.0'
  s.summary        = 'Native incoming-ride bell chime alert for Ryno Partner'
  s.description    = 'Synthesizes and plays a warm incoming-ride alert chime on iOS via AVFoundation.'
  s.author         = 'RYNO'
  s.homepage       = 'https://ryno.app'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.swift_version  = '5.9'
  s.source_files   = '**/*.{h,m,mm,swift}'
end
