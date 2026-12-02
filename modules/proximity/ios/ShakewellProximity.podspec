Pod::Spec.new do |s|
  s.name = 'ShakewellProximity'
  s.version = '1.0.0'
  s.summary = 'Foreground BLE handshake transport for ShakeWell'
  s.description = 'Transfers signed short-lived server tokens using a readable GATT characteristic.'
  s.license = { :type => 'Proprietary' }
  s.author = 'ShakeWell'
  s.homepage = 'https://expo.dev'
  s.platforms = { :ios => '15.1' }
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m,mm,swift}'
  s.frameworks = 'CoreBluetooth'
end
