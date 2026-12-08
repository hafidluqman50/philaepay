// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MerchantRegistry} from "../src/MerchantRegistry.sol";
import {PhilaePayRouter} from "../src/PhilaePayRouter.sol";
import {MLDSAVerifier} from "../src/accounts/MLDSAVerifier.sol";

contract DeployRouterOnly is Script {
    address private constant TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;

    function run() external returns (PhilaePayRouter router) {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        address registry = vm.envAddress("REGISTRY_ADDRESS");
        address verifier = vm.envAddress("VERIFIER_ADDRESS");

        vm.startBroadcast(deployerKey);
        router = new PhilaePayRouter(IERC20(TUSD8), MerchantRegistry(registry), MLDSAVerifier(verifier));
        vm.stopBroadcast();

        console.log("router", address(router));
    }
}
