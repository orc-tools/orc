// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "orc-fluid-diarizer",
    platforms: [.macOS(.v14)],
    products: [
        .executable(name: "orc-fluid-diarizer", targets: ["OrcFluidDiarizer"]),
    ],
    dependencies: [
        .package(url: "https://github.com/FluidInference/FluidAudio.git", from: "0.7.0"),
    ],
    targets: [
        .executableTarget(
            name: "OrcFluidDiarizer",
            dependencies: [
                .product(name: "FluidAudio", package: "FluidAudio"),
            ]
        ),
    ]
)
