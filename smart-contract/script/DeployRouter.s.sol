// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MerchantRegistry} from "../src/MerchantRegistry.sol";
import {PhilaePayRouter} from "../src/PhilaePayRouter.sol";
import {MLDSAVerifier} from "../src/accounts/MLDSAVerifier.sol";

/// @notice Deploys the verifier and the ML-DSA router against the existing registry.
/// @dev The registry is NOT redeployed: it already holds registered merchants.
contract DeployRouter is Script {
    address private constant TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;

    function run() external returns (MLDSAVerifier verifier, PhilaePayRouter router) {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        address registryAddress = vm.envAddress("REGISTRY_ADDRESS");

        vm.startBroadcast(deployerKey);
        verifier = new MLDSAVerifier();
        router = new PhilaePayRouter(IERC20(TUSD8), MerchantRegistry(registryAddress), verifier);
        vm.stopBroadcast();

        console.log("verifier", address(verifier));
        console.log("router", address(router));
        console.log("registry", registryAddress);
    }
}
